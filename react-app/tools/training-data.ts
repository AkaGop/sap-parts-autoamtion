/**
 * The data of the training app (M15.4): the sample parts of the automatic tests plus quotes to go with them. Two quotes
 * have parts in every state, the third one is new: its lines are for the exercise. `npm run training-data` writes it to
 * training/training-data.json; only the training build takes it along.
 */
import type { NewRecord } from "../src/domain/types";
import type { TrainingData } from "../src/services/training-service";
import { SAMPLE_PARTS } from "../tests/sample/sample-parts";

const quote = (q: Partial<NewRecord<"quotes">>): NewRecord<"quotes"> =>
  ({ kind: "pdf", currency: "EUR", line_count: 0, check_count: 0, ...q }) as NewRecord<"quotes">;

const NEW_QUOTE = "Q-2026-00003";
const LINES = [
  ["SAMPLE-1001", "Solenoid valve 5/2 24V DC", 2, 86.4, 1, 10],
  ["SAMPLE-1002", "Pressure sensor 0-10 bar M12", 4, 112.0, 1, 14],
  ["SAMPLE-1003", "Pneumatic fitting QS-8 G1/8", 50, 3.15, 10, 5],
  ["SAMPLE-1004", "Seal kit for cylinder D32", 5, 24.9, 5, 12],
  ["SAMPLE-1005", "Freight and packaging", 1, 18.0, null, null],
] as const;

export function buildTrainingData(): TrainingData {
  // a part that is Sent to SAP needs its run; in training the runs are made by the exercise
  const parts = SAMPLE_PARTS.filter((p) => p.status !== "in_handover").map((p) => ({
    ...p,
    quote_id: p.sap_system === "P50" ? "Q-2026-00001" : "Q-2026-00002",
    handover_batch_id: null,
  }));
  return {
    format: 1,
    entities: {
      quotes: [
        quote({
          file_name: "Training quote A.pdf",
          supplier_name: "Sample Pneumatics",
          quote_no: "TR-100",
          quote_date: "2026-10-05",
        }),
        quote({
          file_name: "Training quote B.pdf",
          supplier_name: "Sample Automation",
          quote_no: "TR-200",
          quote_date: "2026-10-12",
        }),
        quote({
          file_name: "Training quote C.pdf",
          supplier_name: "Sample Pneumatics",
          quote_no: "TR-300",
          quote_date: "2026-11-02",
          line_count: LINES.length,
          net_total: 920.8,
        }),
      ],
      quoteLines: LINES.map(([mfr_part_no, description, qty, price, moq, lead], i) => ({
        quote_id: NEW_QUOTE,
        pos: String((i + 1) * 10),
        mfr_part_no,
        description,
        qty,
        unit: "PCS",
        unit_price: price,
        price_per: 1,
        line_value: Math.round(qty * price * 100) / 100,
        currency: "EUR",
        net_price_eur: price,
        moq,
        lead_time_days: lead,
        check: "OK",
      })) as unknown as NewRecord<"quoteLines">[],
      parts: parts as NewRecord<"parts">[],
    },
  };
}
