export function ok(res, data, message = "OK", status = 200, meta) {
    return res.status(status).json({ success: true, message, data, ...(meta ? { meta } : {}) });
}
export function created(res, data, message = "Created") {
    return ok(res, data, message, 201);
}
export function noContent(res, message = "Deleted") {
    return res.status(200).json({ success: true, message, data: null });
}
//# sourceMappingURL=response.js.map