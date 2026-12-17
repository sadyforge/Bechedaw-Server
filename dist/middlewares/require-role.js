export function requireRole(...roles) {
    return (request, response, next) => {
        if (!request.authUser || !roles.includes(request.authUser.role)) {
            response.status(403).json({ success: false, message: "You do not have permission for this action" });
            return;
        }
        next();
    };
}
export function requireApprovedSeller(request, response, next) {
    if (request.authUser?.role !== "seller" || request.authUser.sellerStatus !== "approved") {
        response.status(403).json({ success: false, message: "Approved seller access is required" });
        return;
    }
    next();
}
export function requireBuyerCapability(request, response, next) {
    if (request.authUser?.role !== "user" && request.authUser?.role !== "seller") {
        response.status(403).json({ success: false, message: "Buyer access is required" });
        return;
    }
    next();
}
