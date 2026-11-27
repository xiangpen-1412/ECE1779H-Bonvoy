CREATE TABLE "api_request_logs" (
    "id" UUID NOT NULL,
    "completed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "method" TEXT NOT NULL,
    "route" TEXT NOT NULL,
    "status" SMALLINT NOT NULL,
    "duration_ms" INTEGER NOT NULL,
    "user_id" UUID,
    "ip" VARCHAR(45),

    CONSTRAINT "api_request_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "api_request_logs_completed_at_idx" ON "api_request_logs"("completed_at");
CREATE INDEX "api_request_logs_method_route_completed_at_id_idx" ON "api_request_logs"("method", "route", "completed_at", "id");
