# Browser evidence — language review

Captured using Orca's real embedded browser on localhost, with actual application
components rendered by a temporary local fixture. The authenticated application
routes remained locked; no authentication bypass, account or business record was
created. The fixture route is removed after testing.

- `cwr-climate-en.png`: English reference labels and Xinjiang climate search.
- `machine-fault-default-en.png`: fault form with translated default source label.
- `ai-contract-form-en.png`: actual contract-generator component in English;
  editable source/sample data intentionally remains Vietnamese.
- `photo-en-a4.pdf`, `photo-vi-a4.pdf`: actual photo-report component exported by
  Orca with A4 page rules matching its production print parent; one page each.
- `photo-en-a4.png`: rendered first page of the English PDF, visually checked.

These are component/fixture tests, not authenticated end-to-end acceptance tests.
No image is claimed to show a production record.
