export function zodToFieldErrors(error) {
    return error.issues.map((issue) => ({
        path: issue.path.map(String).join("."),
        message: issue.message,
    }));
}
//# sourceMappingURL=zod.js.map