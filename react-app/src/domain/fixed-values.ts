/**
 * Values that were settings until 2026-12-23 and are fixed now (decision 123): nobody changed them, they only filled
 * the Settings page. To change one, change it here.
 */

/** Admin correction of a created part: characters its reason needs. A reason for cancelling is optional. */
export const ADMIN_REASON_MIN = 5;
/** "Use for" in SAP. */
export const USE_FOR_MAX = 30;
export const MATERIAL_GROUP_SPEC = "3601-3608";
/** Duplicates: a description is similar when its first words are the same. */
export const SIMILAR_WORDS = 2;

/**
 * Rules the SAP profile (the Defaults sheet of the Python tool) still holds in old records and backups. What stands
 * there is not used any more; these values are.
 */
export const FIXED_PROFILE: Readonly<Record<string, string>> = {
  use_for_required: "Y",
  use_for_max_length: String(USE_FOR_MAX),
  allowed_material_groups: MATERIAL_GROUP_SPEC,
  translate_de: "Y",
  po_text_en_template: "{mfr_part_no}\\n{desc_en}",
  po_text_de_template: "{mfr_part_no}\\n{desc_de}",
  // SAP gets the description in English and German only (decision 123); before, Korean had the English text
  extra_desc_languages: "",
  // the MOQ goes to SAP as the reorder point (decision 123)
  moq_use: "NONE",
};
