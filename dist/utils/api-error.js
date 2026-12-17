export class ApiError extends Error {
    statusCode;
    errorSources;
    constructor(statusCode, message, errorSources = []) {
        super(message);
        this.statusCode = statusCode;
        this.errorSources = errorSources;
        this.name = "ApiError";
    }
}
