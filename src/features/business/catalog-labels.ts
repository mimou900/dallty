import { useTranslation } from "@/lib/i18n/hooks";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";

/** Salon types and service categories are stored as fixed English values.
 *  These maps turn a stored value into a label in the visitor's language. */
const SHOP_TYPE_KEY: Record<string, NamespaceKeyMap["client"]> = {
  "Beauty salon": "shop_type.beauty_salon",
  Barbershop: "shop_type.barbershop",
  "Nail studio": "shop_type.nail_studio",
  "Spa & wellness": "shop_type.spa",
  "Skin clinic": "shop_type.skin_clinic",
  "Makeup studio": "shop_type.makeup_studio",
  "Hair studio": "shop_type.hair_studio",
  "Hair Salon": "shop_type.hair_studio",
  "Beauty Salon": "shop_type.beauty_salon",
  "Nail Salon": "shop_type.nail_studio",
  "Makeup Studio": "shop_type.makeup_studio",
  Spa: "service_category.spa",
  Massage: "service_category.massage",
  Waxing: "service_category.waxing",
  Skincare: "service_category.facial",
  "Laser Hair Removal": "service_category.laser",
  "Eyebrows & Lashes": "shop_type.lashes",
  "Permanent Makeup": "shop_type.permanent_makeup",
  "Wellness Center": "shop_type.spa",
  Other: "shop_type.other",
};

const SERVICE_CATEGORY_KEY: Record<string, NamespaceKeyMap["client"]> = {
  hair: "service_category.hair",
  barber: "service_category.barber",
  nails: "service_category.nails",
  spa: "service_category.spa",
  facial: "service_category.facial",
  makeup: "service_category.makeup",
  waxing: "service_category.waxing",
  laser: "service_category.laser",
  massage: "service_category.massage",
  general: "service_category.general",
};

export function useCatalogLabels() {
  const { t } = useTranslation("client");
  return {
    /** Unknown values are shown as the owner typed them. */
    shopType: (value: string) => (SHOP_TYPE_KEY[value] ? t(SHOP_TYPE_KEY[value]) : value),
    serviceCategory: (value: string) => {
      const key = SERVICE_CATEGORY_KEY[value.toLowerCase()];
      return key ? t(key) : value;
    },
  };
}
