# SharePoint list blueprint

Generated from `react-app/src/domain/schema.ts` by `npm run blueprint` - do not edit by hand.
A test fails when this file is out of date.

## Rules for every list

- **Title** and the column `app_id` hold the app ID (`id`), so SharePoint item IDs are never used by the app.
- **`data_json`** (multiple lines of text) holds the complete record - this is what the app reads back. The other columns mirror it for views, filters and Power BI.
- Every list also has the system columns below (who/when, `version` for parallel-edit checks).
- **Indexed** columns: create a SharePoint index (needed for filters on lists that can pass 5,000 items).
- Lists and JSON values are stored as text; the app reads and writes them.
- **File content** (columns marked *file*) is not a column: it is kept in the list `SAP_Files` (see the end of this file).
- The lists are created from `sharepoint/sap-lists.json` (generated with `npm run lists`), see `sharepoint/CREATE_LISTS.md`.

### System columns (every list)

| Column | Label | SharePoint type | Required | Indexed | Notes |
|---|---|---|---|---|---|
| `id` | App ID | Single line of text | yes | yes | unique |
| `created_at` | Created at | Date and time | yes |  |  |
| `created_by` | Created by | Single line of text | yes |  |  |
| `modified_at` | Modified at | Date and time | yes | yes |  |
| `modified_by` | Modified by | Single line of text | yes |  |  |
| `version` | Version | Number | yes |  | Raised on every save; used to detect parallel edits |

## Lists

| # | List | What | Columns |
|---|---|---|---|
| 1 | [SAP_Parts](#sap_parts) | One spare part from first idea (or quote line) to SAP number. | 51 |
| 2 | [SAP_Quotes](#sap_quotes) | One uploaded supplier quote (PDF) or AT&S spare part list (Excel). | 27 |
| 3 | [SAP_QuoteLines](#sap_quotelines) | One line read from a quote, with its check result. | 25 |
| 4 | [SAP_Handovers](#sap_handovers) | One text file for the SAP script and the results read back (SAP Monitor). | 18 |
| 5 | [SAP_MasterList](#sap_masterlist) | The master spare part list (replaces Spare_Part_Master_List_HTB3.xlsx). | 26 |
| 6 | [SAP_Classes](#sap_classes) | Allowed classification classes (Material_Code.xlsx). | 5 |
| 7 | [SAP_ToolLines](#sap_toollines) | Allowed 'Use for' entries: lines, names for several lines, groups, N/A (Tool_lines.xlsx). | 5 |
| 8 | [SAP_Suppliers](#sap_suppliers) | SAP supplier master (Supplier_Master_List.xlsx). | 8 |
| 9 | [SAP_SupplierAliases](#sap_supplieraliases) | Supplier name as written in quotes -> SAP supplier no. (Suppliers.xlsx, learned). | 5 |
| 10 | [SAP_Glossary](#sap_glossary) | English-German terms; learned entries come from confirmed texts (Glossary_EN_DE.xlsx). | 5 |
| 11 | [SAP_CharMap](#sap_charmap) | Classification characteristic -> part field it is filled from. | 2 |
| 12 | [SAP_MaterialGroups](#sap_materialgroups) | Material groups allowed for spare parts (3601-3608). | 3 |
| 13 | [SAP_ExchangeRates](#sap_exchangerates) | Currency -> EUR (exchange_rates.txt). | 3 |
| 14 | [SAP_Profiles](#sap_profiles) | The SAP default values for one plant (Defaults sheet). One profile: HTB3 / 0230. | 3 |
| 15 | [SAP_Settings](#sap_settings) | One app setting per row (described in config/settings-registry.ts). | 2 |
| 16 | [SAP_Users](#sap_users) | People who use the app and their roles (matched to the Microsoft sign-in by email). | 4 |
| 17 | [SAP_Roles](#sap_roles) | Roles and their permission keys (role names decided later). | 2 |
| 18 | [SAP_Attachments](#sap_attachments) | Files of a part (datasheet, photo, drawing). Local mode: the file is kept in the browser; SharePoint: library SAP_Documents or list SAP_Files, read only when the file is opened (decisions 71, 122). | 6 |
| 19 | [SAP_AuditLog](#sap_auditlog) | Who changed what and when. Written by the app on every save; never edited. | 7 |
| 20 | [SAP_ErrorLog](#sap_errorlog) | What went wrong in the app, for support. Written by the app only; nothing leaves the site. | 7 |
| 21 | [SAP_MachineNames](#sap_machinenames) | Master list: the machine manufacturer that belongs to a Use for name. | 2 |
| 22 | [SAP_RiskDecisions](#sap_riskdecisions) | Dashboard, Risks: what the team decided about a part with a long delivery and no minimum stock. | 8 |
| 23 | [SAP_MissingParts](#sap_missingparts) | Dashboard, Missing parts: a part was needed and was not there, and how long the machine stood. | 7 |

## SAP_Parts

One spare part from first idea (or quote line) to SAP number. App entity `parts`; record name: `desc_en`; ids like `SP-2026-00001`.

| Column | Label | SharePoint type | Required | Indexed | Notes |
|---|---|---|---|---|---|
| `status` | Status | Choice | yes | yes | choices: to_fill, ready_for_sap, in_handover, created, cancelled |
| `plant` | Plant | Single line of text | yes |  | Hidden for now; HTB3 / 0230 only (decision 33) |
| `sap_system` | SAP system | Choice | yes | yes | choices: C48, P50 |
| `sap_profile_id` | SAP profile | Single line of text |  |  |  |
| `desc_en` | Description EN | Single line of text |  | yes | max 40 |
| `desc_de` | Description DE | Single line of text |  |  | max 40 |
| `de_state` | German text state | Choice | yes |  | choices: empty, suggested, confirmed |
| `desc_en_suggested` | EN text is a suggestion | Yes/No |  |  |  |
| `base_uom` | Base unit of measure | Single line of text |  |  | max 3 |
| `material_group` | Material group | Single line of text |  |  | max 9 |
| `class_name` | Class | Single line of text |  | yes |  |
| `part_category` | Part category | Choice |  |  | choices: New part, Consumable |
| `manufacturer_name` | Manufacturer name | Single line of text |  |  |  |
| `mfr_part_no` | Manufacturer part number | Single line of text |  | yes | max 40 |
| `manufacturer_no` | SAP supplier / manufacturer no. | Single line of text |  |  | max 10 |
| `country_origin` | Country of origin | Single line of text |  |  | max 3 |
| `comm_code` | Commodity / import code | Single line of text |  |  |  |
| `military` | Military good | Yes/No |  |  |  |
| `price` | Moving price (EUR) | Number |  |  |  |
| `moq` | MOQ | Number |  |  |  |
| `planned_deliv_time` | Planned delivery time (days) | Number |  |  |  |
| `reorder_point` | Reorder point | Number |  |  |  |
| `mrp_controller` | MRP controller (empty = profile default) | Single line of text |  |  |  |
| `purchasing_group` | Purchasing group (empty = profile default) | Single line of text |  |  |  |
| `consignment` | Consignment stock | Yes/No |  |  |  |
| `po_text_en` | PO text EN (empty = template) | Multiple lines of text (plain) |  |  |  |
| `po_text_de` | PO text DE (empty = template) | Multiple lines of text (plain) |  |  |  |
| `use_for` | Use for (lines) | Single line of text |  |  | max 255 |
| `extra_chars` | Extra characteristics (name = value) | Multiple lines of text (JSON) |  |  |  |
| `quote_id` | Quote | Single line of text |  | yes |  |
| `quote_line_id` | Quote line | Single line of text |  |  |  |
| `src_desc` | Supplier description (quote) | Single line of text |  |  |  |
| `src_mfr_part` | Manufacturer part no. (quote) | Single line of text |  |  |  |
| `src_qty` | Quantity (quote) | Number |  |  |  |
| `src_ref` | Source (quote / spare part list) | Single line of text |  |  |  |
| `mnt_engineer` | MNT engineer | Single line of text |  |  |  |
| `remarks` | Remarks | Multiple lines of text (plain) |  |  |  |
| `create_anyway` | Create even if a duplicate is found | Yes/No |  |  |  |
| `submitted_by` | Submitted by | Single line of text |  |  |  |
| `submitted_at` | Submitted at | Date and time |  |  |  |
| `cancel_reason` | Cancel reason | Single line of text |  |  |  |
| `cancelled_by` | Cancelled by | Single line of text |  |  |  |
| `cancelled_at` | Cancelled at | Date and time |  |  |  |
| `handover_batch_id` | Hand-over batch | Single line of text |  | yes |  |
| `sap_matnr` | SAP material number | Single line of text |  | yes |  |
| `sap_main` | SAP main record | Choice |  |  | choices: ok, failed, skipped |
| `sap_new` | SAP valuation type NEW | Choice |  |  | choices: ok, failed, skipped |
| `sap_unv` | SAP valuation type UNV | Choice |  |  | choices: ok, failed, skipped |
| `sap_message` | SAP message | Multiple lines of text (plain) |  |  |  |
| `sap_created_by` | Created in SAP by | Single line of text |  |  |  |
| `sap_created_at` | Created in SAP at | Date and time |  | yes |  |

## SAP_Quotes

One uploaded supplier quote (PDF) or AT&S spare part list (Excel). App entity `quotes`; record name: `file_name`; ids like `Q-2026-00001`.

| Column | Label | SharePoint type | Required | Indexed | Notes |
|---|---|---|---|---|---|
| `file_name` | File name | Single line of text | yes |  |  |
| `kind` | Kind | Choice | yes |  | choices: pdf, spare_part_list |
| `layout` | Layout / template | Single line of text |  |  |  |
| `supplier_name` | Supplier name | Single line of text |  | yes |  |
| `supplier_no` | SAP supplier no. | Single line of text |  |  |  |
| `quote_no` | Quote number | Single line of text |  | yes |  |
| `quote_date` | Quote date | Date only |  |  |  |
| `valid_until` | Valid until | Date only |  |  |  |
| `currency` | Currency | Single line of text |  |  | max 3 |
| `net_total` | Net total | Number |  |  |  |
| `final_amount` | Final amount | Number |  |  |  |
| `min_order_amount` | Minimum order amount | Number |  |  |  |
| `payment_terms` | Payment terms | Single line of text |  |  |  |
| `incoterms` | Incoterms | Single line of text |  |  |  |
| `line_count` | Lines | Number |  |  |  |
| `check_count` | Lines with CHECK | Number |  |  |  |
| `notes` | Document notes | Multiple lines of text (JSON list) |  |  |  |
| `validity_text` | Validity as printed | Single line of text |  |  |  |
| `vat_rate` | VAT % | Number |  |  |  |
| `vat_amount` | VAT amount | Number |  |  |  |
| `inquiry_ref` | Your inquiry / reference | Single line of text |  |  |  |
| `issues` | Document checks | Multiple lines of text (JSON) |  |  |  |
| `archived_at` | Archived at | Date and time |  |  | Empty = in work (M9.8) |
| `archived_by` | Archived by | Single line of text |  |  |  |
| `mime` | File type | Single line of text |  |  |  |
| `size` | Size (bytes) | Number |  |  |  |
| `content` | File content (base64) | Multiple lines of text (plain) |  |  | file: kept in SAP_Files; SharePoint: kept in the library SAP_Documents, or in the list SAP_Files (parts of 60,000 characters); read only when the file is opened |

## SAP_QuoteLines

One line read from a quote, with its check result. App entity `quoteLines`; record name: `description`.

| Column | Label | SharePoint type | Required | Indexed | Notes |
|---|---|---|---|---|---|
| `quote_id` | Quote | Single line of text | yes | yes |  |
| `pos` | Position | Single line of text |  |  |  |
| `supplier_part_no` | Supplier part no. | Single line of text |  |  |  |
| `mfr_part_no` | Manufacturer part no. | Single line of text |  | yes |  |
| `description` | Description | Single line of text |  |  |  |
| `long_text` | Long text | Multiple lines of text (plain) |  |  |  |
| `qty` | Quantity | Number |  |  |  |
| `unit` | Unit | Single line of text |  |  |  |
| `unit_price` | Unit price | Number |  |  |  |
| `price_per` | Price per | Number |  |  |  |
| `line_value` | Line value | Number |  |  |  |
| `currency` | Currency | Single line of text |  |  | max 3 |
| `discount_pct` | Discount % | Number |  |  |  |
| `net_price_eur` | Net price EUR | Number |  |  |  |
| `moq` | MOQ | Number |  |  |  |
| `lead_time_days` | Lead time (days) | Number |  |  |  |
| `ats_matnr` | AT&S material no. (already in SAP) | Single line of text |  |  |  |
| `check` | Check | Choice | yes |  | choices: OK, NOTE, CHECK, ERROR, IN_SAP |
| `notes` | Notes | Multiple lines of text (JSON list) |  |  |  |
| `source_area` | Where in the file (page, box) | Multiple lines of text (JSON) |  |  |  |
| `issues` | Line checks | Multiple lines of text (JSON) |  |  |  |
| `category` | Category | Single line of text |  |  |  |
| `country` | Country of origin | Single line of text |  |  |  |
| `hs_code` | HS code | Single line of text |  |  |  |
| `part_id` | Part created from this line | Single line of text |  | yes |  |

## SAP_Handovers

One text file for the SAP script and the results read back (SAP Monitor). App entity `handovers`; record name: `file_name`; ids like `HO-2026-00001`.

| Column | Label | SharePoint type | Required | Indexed | Notes |
|---|---|---|---|---|---|
| `sap_system` | SAP system | Choice | yes |  | choices: C48, P50 |
| `part_ids` | Parts | Multiple lines of text (JSON list) | yes |  |  |
| `file_name` | File name | Single line of text | yes |  |  |
| `exported_by` | Exported by | Single line of text | yes |  |  |
| `exported_at` | Exported at | Date and time | yes |  |  |
| `imported_at` | Results imported at | Date and time |  |  |  |
| `result_summary` | Result summary | Single line of text |  |  |  |
| `result_rows` | Results per part | Multiple lines of text (JSON) |  |  | What SAP said per part: result, SAP number, steps, message, findings, time, seconds (SAP Monitor) |
| `log_info` | From the log of the script | Multiple lines of text (JSON) |  |  | Seconds of the run, where it stopped, per part the duplicate search and the seconds per step |
| `archived_at` | Archived at | Date and time |  |  | Empty = in work (M9.9) |
| `archived_by` | Archived by | Single line of text |  |  |  |
| `robot_state` | SAP robot | Choice |  |  | choices: waiting, running, done, failed; Set by the SAP robot flow: waiting, running, done, failed. Empty = the script was started by hand |
| `robot_started_at` | Robot started at | Date and time |  |  |  |
| `robot_finished_at` | Robot finished at | Date and time |  |  |  |
| `robot_result` | Robot results | Multiple lines of text (plain) |  |  | The results text the robot hands back, the same as the script's results file; the app reads it |
| `mime` | File type | Single line of text |  |  |  |
| `size` | Size (bytes) | Number |  |  |  |
| `content` | File content (base64) | Multiple lines of text (plain) |  |  | file: kept in SAP_Files; SharePoint: kept in the list SAP_Files (parts of 60,000 characters), read only when the file is opened |

## SAP_MasterList

The master spare part list (replaces Spare_Part_Master_List_HTB3.xlsx). App entity `masterList`; record name: `supplier_description`.

| Column | Label | SharePoint type | Required | Indexed | Notes |
|---|---|---|---|---|---|
| `item_no` | Item no. | Number |  | yes |  |
| `supplier_description` | Supplier product description | Single line of text |  |  |  |
| `supplier_part_no` | Supplier spare part number | Single line of text |  |  |  |
| `manufacturer` | Spare part manufacturer | Single line of text |  |  |  |
| `mfr_part_no` | Manufacturer spare part number | Single line of text |  | yes |  |
| `standard_designation` | Standard designation | Single line of text |  |  |  |
| `quantity` | Quantity | Number |  |  |  |
| `unit` | Unit | Single line of text |  |  |  |
| `moq` | MOQ | Number |  |  |  |
| `price` | Spare part price | Number |  |  |  |
| `currency` | Currency | Single line of text |  |  | max 3 |
| `lead_time` | Lead time | Single line of text |  |  |  |
| `min_stock` | Suggested minimum stock | Number |  |  |  |
| `part_type` | Type (spare part / Consumable) | Single line of text |  |  |  |
| `storage_conditions` | Special storage conditions | Single line of text |  |  |  |
| `sap_matnr` | AT&S SAP number | Single line of text |  | yes | unique |
| `sap_created_by` | SAP master data created by | Single line of text |  |  |  |
| `date` | Date | Date only |  | yes |  |
| `supplier` | Spare part supplier | Single line of text |  |  |  |
| `country_origin` | Country of origin | Single line of text |  |  |  |
| `machine_manufacturer` | Machine manufacturer | Single line of text |  |  |  |
| `mnt_engineer` | MNT engineer | Single line of text |  |  |  |
| `comments` | Comments | Multiple lines of text (plain) |  |  |  |
| `transfer_flag` | Transfer SAP spare part list | Single line of text |  |  |  |
| `part_id` | Part | Single line of text |  | yes |  |
| `sap_system` | SAP system | Choice |  |  | choices: C48, P50 |

## SAP_Classes

Allowed classification classes (Material_Code.xlsx). App entity `classes`; record name: `class_name`.

| Column | Label | SharePoint type | Required | Indexed | Notes |
|---|---|---|---|---|---|
| `class_name` | Class | Single line of text | yes | yes | unique |
| `keyword` | Keyword | Single line of text | yes |  |  |
| `language` | Language | Single line of text |  |  |  |
| `class_type` | Type | Single line of text |  |  |  |
| `active` | Active | Yes/No | yes |  |  |

## SAP_ToolLines

Allowed 'Use for' entries: lines, names for several lines, groups, N/A (Tool_lines.xlsx). App entity `toolLines`; record name: `code`.

| Column | Label | SharePoint type | Required | Indexed | Notes |
|---|---|---|---|---|---|
| `code` | Code | Single line of text | yes |  | unique |
| `meaning` | Meaning | Single line of text |  |  |  |
| `kind` | Kind | Choice | yes |  | choices: line, name, group, na |
| `members` | Lines in this group | Multiple lines of text (JSON list) |  |  |  |
| `active` | Active | Yes/No | yes |  |  |

## SAP_Suppliers

SAP supplier master (Supplier_Master_List.xlsx). App entity `suppliers`; record name: `name`.

| Column | Label | SharePoint type | Required | Indexed | Notes |
|---|---|---|---|---|---|
| `supplier_no` | Supplier number | Single line of text | yes | yes | unique |
| `name` | Name | Single line of text | yes | yes |  |
| `search_term` | Search term | Single line of text |  |  |  |
| `country` | Country | Single line of text |  |  |  |
| `postal_code` | Postal code | Single line of text |  |  |  |
| `city` | City | Single line of text |  |  |  |
| `por` | POr | Single line of text |  |  |  |
| `active` | Active | Yes/No |  |  | Empty = active. A supplier that parts use is deactivated, not deleted (decision 50) |

## SAP_SupplierAliases

Supplier name as written in quotes -> SAP supplier no. (Suppliers.xlsx, learned). App entity `supplierAliases`; record name: `quote_name`.

| Column | Label | SharePoint type | Required | Indexed | Notes |
|---|---|---|---|---|---|
| `quote_name` | Supplier (as in the quotes) | Single line of text | yes |  | unique |
| `supplier_no` | SAP supplier no. | Single line of text |  |  |  |
| `country` | Country of origin | Single line of text |  |  |  |
| `manufacturer_name` | Manufacturer name | Single line of text |  |  |  |
| `note` | Note | Single line of text |  |  |  |

## SAP_Glossary

English-German terms; learned entries come from confirmed texts (Glossary_EN_DE.xlsx). App entity `glossary`; record name: `en`.

| Column | Label | SharePoint type | Required | Indexed | Notes |
|---|---|---|---|---|---|
| `en` | English | Single line of text | yes | yes |  |
| `de` | German | Single line of text | yes |  |  |
| `note` | Note | Single line of text |  |  |  |
| `source` | Source | Choice | yes |  | choices: seed, learned |
| `sap_matnr` | SAP number (learned) | Single line of text |  |  |  |

## SAP_CharMap

Classification characteristic -> part field it is filled from. App entity `charMap`; record name: `characteristic`.

| Column | Label | SharePoint type | Required | Indexed | Notes |
|---|---|---|---|---|---|
| `characteristic` | Characteristic (as in classification) | Single line of text | yes |  | unique |
| `part_field` | Filled from part field | Single line of text | yes |  |  |

## SAP_MaterialGroups

Material groups allowed for spare parts (3601-3608). App entity `materialGroups`; record name: `code`.

| Column | Label | SharePoint type | Required | Indexed | Notes |
|---|---|---|---|---|---|
| `code` | Code | Single line of text | yes |  | unique |
| `meaning` | Meaning | Single line of text | yes |  |  |
| `active` | Active | Yes/No | yes |  |  |

## SAP_ExchangeRates

Currency -> EUR (exchange_rates.txt). App entity `exchangeRates`; record name: `currency`.

| Column | Label | SharePoint type | Required | Indexed | Notes |
|---|---|---|---|---|---|
| `currency` | Currency | Single line of text | yes |  | max 3; unique |
| `rate_to_eur` | 1 unit = x EUR | Number | yes |  |  |
| `valid_from` | Valid from | Date only |  |  |  |

## SAP_Profiles

The SAP default values for one plant (Defaults sheet). One profile: HTB3 / 0230. App entity `sapProfiles`; record name: `name`.

| Column | Label | SharePoint type | Required | Indexed | Notes |
|---|---|---|---|---|---|
| `name` | Name | Single line of text | yes |  | unique |
| `plant` | Plant | Single line of text | yes |  |  |
| `values` | SAP default values | Multiple lines of text (JSON) | yes |  |  |

## SAP_Settings

One app setting per row (described in config/settings-registry.ts). App entity `settings`; record name: `key`.

| Column | Label | SharePoint type | Required | Indexed | Notes |
|---|---|---|---|---|---|
| `key` | Key | Single line of text | yes |  | unique |
| `value` | Value | Multiple lines of text (JSON) |  |  |  |

## SAP_Users

People who use the app and their roles (matched to the Microsoft sign-in by email). App entity `users`; record name: `name`.

| Column | Label | SharePoint type | Required | Indexed | Notes |
|---|---|---|---|---|---|
| `email` | Email | Single line of text | yes | yes | unique |
| `name` | Name | Single line of text | yes |  |  |
| `roles` | Roles | Multiple lines of text (JSON list) | yes |  |  |
| `active` | Active | Yes/No | yes |  |  |

## SAP_Roles

Roles and their permission keys (role names decided later). App entity `roles`; record name: `name`.

| Column | Label | SharePoint type | Required | Indexed | Notes |
|---|---|---|---|---|---|
| `name` | Name | Single line of text | yes |  | unique |
| `permissions` | Permissions | Multiple lines of text (JSON list) | yes |  |  |

## SAP_Attachments

Files of a part (datasheet, photo, drawing). Local mode: the file is kept in the browser; SharePoint: library SAP_Documents or list SAP_Files, read only when the file is opened (decisions 71, 122). App entity `attachments`; record name: `file_name`.

| Column | Label | SharePoint type | Required | Indexed | Notes |
|---|---|---|---|---|---|
| `part_id` | Part | Single line of text | yes | yes |  |
| `file_name` | File name | Single line of text | yes |  | max 200 |
| `kind` | Kind | Choice | yes |  | choices: datasheet, photo, drawing, quote, other |
| `mime` | File type | Single line of text |  |  |  |
| `size` | Size (bytes) | Number | yes |  |  |
| `content` | File content (base64) | Multiple lines of text (plain) |  |  | file: kept in SAP_Files; SharePoint: kept in the library SAP_Documents, or in the list SAP_Files (parts of 60,000 characters); read only when the file is opened |

## SAP_AuditLog

Who changed what and when. Written by the app on every save; never edited. App entity `audit`; record name: `summary`.

| Column | Label | SharePoint type | Required | Indexed | Notes |
|---|---|---|---|---|---|
| `at` | At | Date and time | yes | yes |  |
| `by` | By | Single line of text | yes | yes |  |
| `entity` | Entity | Single line of text | yes | yes |  |
| `record_id` | Record | Single line of text | yes | yes |  |
| `action` | Action | Choice | yes |  | choices: create, update, delete, transition, import, export, restore |
| `summary` | Summary | Single line of text |  |  |  |
| `changes` | Changes (field: old -> new) | Multiple lines of text (JSON) |  |  |  |

## SAP_ErrorLog

What went wrong in the app, for support. Written by the app only; nothing leaves the site. App entity `errors`; record name: `message`.

| Column | Label | SharePoint type | Required | Indexed | Notes |
|---|---|---|---|---|---|
| `at` | At | Date and time | yes | yes |  |
| `by` | By | Single line of text | yes | yes |  |
| `app_version` | App version | Single line of text | yes |  |  |
| `script_version` | SAP script version | Single line of text |  |  |  |
| `page` | Page | Single line of text |  |  |  |
| `message` | Message shown | Single line of text | yes |  |  |
| `detail` | Technical detail | Multiple lines of text (plain) |  |  |  |

## SAP_MachineNames

Master list: the machine manufacturer that belongs to a Use for name. App entity `machineNames`; record name: `use_for`.

| Column | Label | SharePoint type | Required | Indexed | Notes |
|---|---|---|---|---|---|
| `use_for` | Use for | Single line of text | yes |  | unique |
| `manufacturer` | Machine manufacturer | Single line of text | yes |  |  |

## SAP_RiskDecisions

Dashboard, Risks: what the team decided about a part with a long delivery and no minimum stock. App entity `riskDecisions`; record name: `name`.

| Column | Label | SharePoint type | Required | Indexed | Notes |
|---|---|---|---|---|---|
| `name` | Part name | Single line of text |  |  |  |
| `part` | Part | Single line of text | yes | yes | unique; Its row in the master list; a test part of C48: the part itself |
| `stops` | Stops a machine | Yes/No | yes |  |  |
| `action` | What we do | Choice |  |  | choices: stock, early, second, repair, accept |
| `who` | Who | Single line of text |  |  |  |
| `until` | Until | Date only |  |  |  |
| `done` | Done | Yes/No |  |  |  |
| `note` | Note | Multiple lines of text (plain) |  |  |  |

## SAP_MissingParts

Dashboard, Missing parts: a part was needed and was not there, and how long the machine stood. App entity `missingParts`; record name: `name`.

| Column | Label | SharePoint type | Required | Indexed | Notes |
|---|---|---|---|---|---|
| `name` | Part name | Single line of text | yes |  |  |
| `part` | Part | Single line of text |  | yes | Its row in the master list; empty: it is not in the list |
| `day` | Day | Date only | yes | yes |  |
| `machine` | Machine | Single line of text | yes |  |  |
| `hours` | Hours the machine stood | Number | yes |  | 0 = it did not stop |
| `reason` | Why it was missing | Choice | yes |  | choices: never, empty, lost, wrong, late |
| `solved` | How it was solved | Multiple lines of text (plain) |  |  |  |

## Lists the storage adds

### SAP_Files

File content of quotes, hand-overs and attachments, base64 in parts of 60,000 characters.

| Column | Label | SharePoint type | Required | Indexed | Notes |
|---|---|---|---|---|---|
| `file_key` | File key (list/id/field) | Single line of text | yes | yes |  |
| `rev` | Revision | Number | yes |  |  |
| `part_no` | Part | Number | yes |  |  |
| `part_count` | Parts | Number | yes |  |  |
| `content` | Content (base64) | Multiple lines of text (plain) | yes |  |  |

### SAP_Counters

Claims for readable ids (SP-2026-00042): the lowest SharePoint ID wins a value.

| Column | Label | SharePoint type | Required | Indexed | Notes |
|---|---|---|---|---|---|
| `counter` | Counter | Single line of text | yes | yes |  |
| `value` | Value | Number | yes |  |  |
