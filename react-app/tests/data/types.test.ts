/** Compile-time checks that record types follow the schema (fails `npm run typecheck` if not). */
import { expectTypeOf } from "vitest";
import type { NewRecord, Part, Supplier, User } from "../../src/domain/types";

describe("record types derived from the schema", () => {
  it("required fields are not nullable, optional ones are", () => {
    expectTypeOf<Part["status"]>().toEqualTypeOf<
      "to_fill" | "ready_for_check" | "ready_for_sap" | "in_handover" | "created" | "cancelled"
    >();
    expectTypeOf<Part["desc_en"]>().toEqualTypeOf<string | null>();
    expectTypeOf<Part["price"]>().toEqualTypeOf<number | null>();
    expectTypeOf<Part["military"]>().toEqualTypeOf<boolean | null>();
    expectTypeOf<Supplier["supplier_no"]>().toEqualTypeOf<string>();
    expectTypeOf<User["roles"]>().toEqualTypeOf<string[]>();
    expectTypeOf<Part["version"]>().toEqualTypeOf<number>();
  });
  it("creating needs only the required data fields", () => {
    expectTypeOf<{ supplier_no: string; name: string }>().toMatchTypeOf<NewRecord<"suppliers">>();
    expectTypeOf<{ name: string }>().not.toMatchTypeOf<NewRecord<"suppliers">>();
  });
});
