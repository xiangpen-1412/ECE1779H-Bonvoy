import type { ResultError } from "../response/result-body.js";

type AppErrorOptions = {
    statusCode: number;
    code: string;
    message: string;
    errors?: ResultError[];
};

export class AppError extends Error {
    readonly statusCode: number;
    readonly code: string;
    readonly errors?: ResultError[];

    constructor(options: AppErrorOptions) {
        super(options.message);

        this.name = "AppError"
        this.statusCode = options.statusCode;
        this.code = options.code;
        this.errors = options.errors;
    }
}