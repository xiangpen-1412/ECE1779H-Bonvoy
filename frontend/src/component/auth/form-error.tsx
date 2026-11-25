import { isApiError } from "@/lib/api/api-erros";

export function FormError({ error, fallback }: { error: unknown; fallback: string }) {
    if (error == null) return null;

    const apiError = isApiError(error) ? error : null;
    const fieldErrors = apiError?.fieldErrors ?? [];

    return (
        <div className="notice" role="alert">
            <p>{apiError?.kind === "http" ? apiError.message : fallback}</p>
            {fieldErrors.length > 0 && (
                <ul className="list-disc pl-5">
                    {fieldErrors.map((fieldError, index) => (
                        <li key={index}>
                            {fieldError.field && fieldError.field !== "body"
                                ? fieldError.field.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase() + " — "
                                : ""}
                            {fieldError.message}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
