import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Scissors, Users, UserCog } from "@/components/icons";
import { supabase } from "@/integrations/supabase/client";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { useTranslation } from "@/lib/i18n/hooks";
import { type NavItem, ADMIN_NAV } from "@/features/desk/navigation";

/* ------------------------------ command palette --------------------------- */

export function GlobalCommand({
  open,
  onOpenChange,
  label,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  label: (item: NavItem) => string;
}) {
  const { t: tCommon } = useTranslation("common");
  const { t: tCustomer } = useTranslation("customer");
  const { t: tStaff } = useTranslation("staff");
  const { t: tServices } = useTranslation("services");
  const navigate = useNavigate();
  const [term, setTerm] = useState("");
  const q = term.trim();

  const results = useQuery({
    queryKey: ["admin-command", q],
    enabled: open && q.length >= 2,
    queryFn: async () => {
      const like = `%${q}%`;
      const [customers, services, staff] = await Promise.all([
        supabase.from("profiles").select("id, full_name, phone").ilike("full_name", like).limit(5),
        supabase.from("services").select("id, name, business_id").ilike("name", like).limit(5),
        supabase
          .from("staff")
          .select("id, full_name, business_id")
          .ilike("full_name", like)
          .limit(5),
      ]);
      return {
        customers: customers.data ?? [],
        services: services.data ?? [],
        staff: staff.data ?? [],
      };
    },
  });

  function go(to: string) {
    onOpenChange(false);
    setTerm("");
    navigate({ to });
  }

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput
        placeholder={tCommon("palette_placeholder")}
        value={term}
        onValueChange={setTerm}
      />
      <CommandList>
        <CommandEmpty>{tCommon("palette_no_matches")}</CommandEmpty>
        <CommandGroup heading={tCommon("palette_go_to")}>
          {ADMIN_NAV.map((item) => (
            <CommandItem key={item.to} value={`nav ${label(item)}`} onSelect={() => go(item.to)}>
              <item.icon className="mr-2 size-4" />
              {label(item)}
            </CommandItem>
          ))}
        </CommandGroup>
        {results.data?.customers.length ? (
          <>
            <CommandSeparator />
            <CommandGroup heading={tCustomer("palette_heading")}>
              {results.data.customers.map((c) => (
                <CommandItem
                  key={c.id}
                  value={`customer ${c.full_name}`}
                  onSelect={() => go("/admin/customers")}
                >
                  <Users className="mr-2 size-4" />
                  {c.full_name || tCommon("palette_unnamed")}
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        ) : null}
        {results.data?.staff.length ? (
          <CommandGroup heading={tStaff("palette_heading")}>
            {results.data.staff.map((s) => (
              <CommandItem
                key={s.id}
                value={`staff ${s.full_name}`}
                onSelect={() => go("/admin/staff")}
              >
                <UserCog className="mr-2 size-4" />
                {s.full_name}
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
        {results.data?.services.length ? (
          <CommandGroup heading={tServices("palette_heading")}>
            {results.data.services.map((s) => (
              <CommandItem
                key={s.id}
                value={`service ${s.name}`}
                onSelect={() => go("/admin/services")}
              >
                <Scissors className="mr-2 size-4" />
                {s.name}
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
      </CommandList>
    </CommandDialog>
  );
}
