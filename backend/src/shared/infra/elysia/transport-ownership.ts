import { t } from "elysia";

/** Present when a record belongs to another Zaimu user through data sharing; `access` is the viewer's level. */
export const sharedOwnership = {
	access: t.Optional(t.Union([t.Literal("OWNER"), t.Literal("EDIT"), t.Literal("VIEW")])),
	ownerId: t.Optional(t.String()),
};
