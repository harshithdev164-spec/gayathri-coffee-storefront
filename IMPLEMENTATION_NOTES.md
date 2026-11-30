# Gayathri Coffee — change notes

## Changes included

### WhatsApp notifications
- New offline orders now trigger the same admin order alert and packing-team alert as online orders.
- Offline customer confirmation remains opt-in in the order form.
- Customer status notifications now cover confirmed, shipped, delivered and cancelled transitions.
- Manual edits to an offline order also trigger the status notification when its status changes.
- A shipped notification is sent even if the tracking URL has not yet been entered; it tells the customer that tracking details will follow.

### WhatsApp bot knowledge
- Added an admin FAQ editor under Admin → WhatsApp.
- Each FAQ has a question, comma-separated matching keywords and an exact answer.
- The bot checks saved FAQ entries after order/product-specific lookups and does not use custom FAQ replies for messages classified as complaints.
- This is keyword-based FAQ management, not LLM fine-tuning or model training.

### Offline orders
- Product catalogue/variant selection was already supported and remains available.
- City entry now offers common city suggestions while still allowing custom city names.
- State/UT is now a dropdown for delivery and separate billing addresses.
- Added a Save Draft action. Drafts are stored in the current browser's local storage and restored when the new offline-order form is opened again. They are not shared across devices or staff browsers.
- A successfully created offline order clears the saved browser draft.

### Excel export
- Orders export now has a consistent accountant-friendly column order.
- Added a separate `Order Items` worksheet with one row per product line, including quantity, unit price and line total.
- Added column widths and filters to both worksheets.

## Required WhatsApp configuration before production use

The server environment must contain:
- `WHATSAPP_ACCESS_TOKEN`
- `WHATSAPP_PHONE_NUMBER_ID`
- `ADMIN_WHATSAPP_NUMBERS` (comma-separated admin numbers; optional topic suffixes are supported)
- Existing `WHATSAPP_BOT_ENABLED` must not be set to `false` if the bot should answer.

Meta must have approved the templates used by this application. This change adds:
- `gc_order_delivered_v1`
- `gc_order_cancelled_v1`

Submit those two new templates from the project root after configuring the Meta credentials:

```bash
node --env-file=.env scripts/create-whatsapp-templates.mjs gc_order_delivered_v1 gc_order_cancelled_v1
```

The template submission is not the same as approval. Customer status messages that use a template will only deliver after Meta approves it. The existing confirmation and shipped templates must also remain approved.

## Verification status

- TypeScript/TSX source transpilation checks passed for all changed TypeScript files.
- The template script passed `node --check`.
- A full dependency-aware typecheck, production build, database integration test and live WhatsApp delivery test were not run because this ZIP does not include `node_modules`, the environment variables, a database connection or Meta credentials.
