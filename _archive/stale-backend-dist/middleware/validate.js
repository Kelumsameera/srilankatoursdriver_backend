import { ApiError } from "../utils/ApiError.js";
import { zodToFieldErrors } from "../utils/zod.js";
/**
 * Validates request parts with Zod. Parsed values (with unknown keys stripped) are
 * stored on `req.validated` – controllers must read from there, never raw input.
 */
export function validate(schemas) {
    return (req, _res, next) => {
        req.validated = req.validated ?? {};
        for (const part of ["params", "query", "body"]) {
            const schema = schemas[part];
            if (!schema)
                continue;
            const result = schema.safeParse(req[part] ?? {});
            if (!result.success) {
                return next(ApiError.badRequest("Validation failed", zodToFieldErrors(result.error)));
            }
            req.validated[part] = result.data;
        }
        next();
    };
}
export function body(req) {
    return req.validated?.body;
}
export function query(req) {
    return req.validated?.query;
}
//# sourceMappingURL=validate.js.map