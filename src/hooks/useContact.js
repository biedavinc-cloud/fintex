import { useQuery } from "@tanstack/react-query";
import { DEFAULT_CONTACT, getPublicContact } from "@/lib/contact-fns";

// Customer-service details set in the back-office (defaults until loaded).
export function useContact() {
  const { data } = useQuery({ queryKey: ["public-contact"], queryFn: () => getPublicContact(), staleTime: 5 * 60_000 });
  return data ?? DEFAULT_CONTACT;
}

export const telHref = (phone) => `tel:${String(phone).replace(/[^+0-9]/g, "")}`;
export const whatsappHref = (phone) => `https://wa.me/${String(phone).replace(/\D/g, "")}`;
