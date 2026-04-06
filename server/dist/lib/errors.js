export class AppError extends Error {
    statusCode;
    expose;
    constructor(message, statusCode = 500, expose = true) {
        super(message);
        this.name = 'AppError';
        this.statusCode = statusCode;
        this.expose = expose;
    }
}
//# sourceMappingURL=errors.js.map