# 0043 - Tags as plain text

Status: code-complete. Pending (not done): visual validation of the picker at desktop and mobile widths; free-text entry for a budget tag that no record uses yet (the budget dialog selects from existing tags); the share-rule tag picker lists own and shared tags together (GET /tags has no owner field).

## Why

Tags are `Category` rows (`userId`, `name`, `color`, `icon`, `parentId`) linked by `TagAssignment.categoryId`.
Every user owns their own rows, so a picker that lists own tags plus tags shared by other owners shows the
same name twice ("Lazer" mine, "Lazer" shared). A tag is only a label: it should be a text value with an
index, identified by that text.

## Design

- `Category` is dropped. `color`, `icon` and subtags (`parentId`) are dropped with it; their data is discarded.
- `TagAssignment` keeps its polymorphic shape but becomes `(userId, tag, entityType, entityId)`:
  `categoryId` is replaced by `tag VarChar(50)` and the denormalised owner `userId` (kept equal to the
  entity owner by `zaimu_ownership_guard`).
    - unique `(userId, tag, entityType, entityId)`; lookup `(entityType, entityId)`; suggestions/filters `(userId, tag)`.
- `MonthlyBudget.categoryId` becomes `tag VarChar(50)`; `DataShareRule.categoryId` becomes `tag VarChar(50)`.
- Tag text is trimmed, internal whitespace collapsed, 1-50 chars, max 20 per record. Matching is exact on
  that normalised text.
- Sharing by tag matches `(ownerId, tag)` exactly (no descendants any more). `zaimu_shared_tags(viewer)`
  returns `(ownerId, tag, canEdit)` derived from the rules and the owner's `TagAssignment` rows.
- API: write bodies take `tags: string[]` (was `tagIds`), responses return `tags: string[]` (was
  `{id,name,color,icon}[]`). `/categories` CRUD and lookup are removed and replaced by a read-only
  `GET /tags` that returns the distinct tags visible to the view (own plus shared), deduplicated by text,
  with search and cursor pagination. Typing a new text creates the tag.
- Frontend: `TagPicker` becomes a combobox over `GET /tags` that accepts free text; no tag management
  screen, colour or icon; guest mode stores plain strings.
- Docs: `docs/business-rules.md` and `docs/engineering-rules.md` describe tags as text.

## Steps

1. [x] SQL: contract, migration (data-preserving copy of tag names), sharing functions, guards, tests.
2. [x] Backend: tag helpers, entities, imports, recurrences, budgets, sharing, sync, `GET /tags`, tests.
3. [x] Regenerate the SDK; frontend: picker, forms, filters, guest data service, tests.
4. [x] Docs and screenshots.
