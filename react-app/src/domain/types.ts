/** Record types, derived from SCHEMA so the model is defined in one place. */
import { SCHEMA, SYSTEM_FIELDS, type EntityName } from "./schema";

type Scalar<F> = F extends { type: "choice"; choices: readonly (infer C)[] }
  ? C
  : F extends { type: "number" }
    ? number
    : F extends { type: "bool" }
      ? boolean
      : F extends { type: "list" }
        ? string[]
        : F extends { type: "json" }
          ? unknown
          : string;

type Value<F> = F extends { required: true } ? Scalar<F> : Scalar<F> | null;

type FieldsOf<E extends EntityName> = (typeof SCHEMA)[E]["fields"];

export type SystemFields = { -readonly [K in keyof typeof SYSTEM_FIELDS]: Value<(typeof SYSTEM_FIELDS)[K]> };
export type DataFields<E extends EntityName> = { -readonly [K in keyof FieldsOf<E>]: Value<FieldsOf<E>[K]> };
export type RecordOf<E extends EntityName> = SystemFields & DataFields<E>;

/** What a caller supplies when creating: data fields only, optional fields may be left out. */
export type NewRecord<E extends EntityName> = {
  [K in keyof DataFields<E> as null extends DataFields<E>[K] ? never : K]: DataFields<E>[K];
} & {
  [K in keyof DataFields<E> as null extends DataFields<E>[K] ? K : never]?: DataFields<E>[K];
};

export type Patch<E extends EntityName> = Partial<DataFields<E>>;

export type Part = RecordOf<"parts">;
export type Quote = RecordOf<"quotes">;
export type QuoteLine = RecordOf<"quoteLines">;
export type Handover = RecordOf<"handovers">;
export type MasterListRow = RecordOf<"masterList">;
export type ClassRow = RecordOf<"classes">;
export type ToolLine = RecordOf<"toolLines">;
export type Supplier = RecordOf<"suppliers">;
export type SupplierAlias = RecordOf<"supplierAliases">;
export type GlossaryTerm = RecordOf<"glossary">;
export type CharMapEntry = RecordOf<"charMap">;
export type MaterialGroup = RecordOf<"materialGroups">;
export type ExchangeRate = RecordOf<"exchangeRates">;
export type SapProfile = RecordOf<"sapProfiles">;
export type SettingRow = RecordOf<"settings">;
export type User = RecordOf<"users">;
export type Role = RecordOf<"roles">;
export type AuditEntry = RecordOf<"audit">;
export type Attachment = RecordOf<"attachments">;
export type PartStatus = Part["status"];
