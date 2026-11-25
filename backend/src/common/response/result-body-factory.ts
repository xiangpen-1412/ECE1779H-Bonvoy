import type {
    FailureResult,
    ResultError,
    SuccessResult,
} from "./result-body.js";

export const ResultBodyFactory = {
    ok: <T>(
        data: T,
        message: string = "Success",
    ): SuccessResult<T> => {
        return {
            success: true,
            code: "SUCCESS",
            message,
            data,
            timestamp: new Date().toISOString(),
        }
    },
    created: <T>(data: T): SuccessResult<T> => {
        return {
            ...ResultBodyFactory.ok(data, "Created"),
            code: "CREATED",
        }
    },
    failure: (code: string, message: string, errors?: ResultError[]): FailureResult=> {
        return {
            success: false,
            code,
            message,
            data: null,
            errors,
            timestamp: new Date().toISOString(),
        }
    }
}