export const CONTACT_EMAIL = "Tailoredlabs@gmail.com";

/**
 * Who sells the passes. Argentine law asks for these on the site, and payments
 * stay off until all three are filled in.
 */
export const SELLER = {
  name: process.env.NEXT_PUBLIC_SELLER_NAME ?? "",
  taxId: process.env.NEXT_PUBLIC_SELLER_TAX_ID ?? "",
  address: process.env.NEXT_PUBLIC_SELLER_ADDRESS ?? "",
};

export const isSellerKnown = Boolean(
  SELLER.name && SELLER.taxId && SELLER.address
);
