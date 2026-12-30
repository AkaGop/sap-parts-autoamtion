/** "Offer 1.PDF" -> "pdf"; "" when the name has no extension. */
export const extOf = (name: string) => (name.includes(".") ? name.split(".").pop()!.toLowerCase() : "");
