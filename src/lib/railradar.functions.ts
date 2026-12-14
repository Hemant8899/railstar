
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { mapRailRadar, railRadarSchema } from "./railradar-data";
import type { Train } from "./train-data";
import { trainNumberSchema } from "./train-search";

const GATEWAY_URL = "https://connector-gateway.lovable.dev/udc_railradar";

const inputSchema = z.object({
  number: trainNumberSchema,
  date: z.iso.date(),
});

export type LiveResult = {
  train: Train | null;
  error: string | null;
  status: number;
  code: string | null;
};

export const getLiveTrain = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => inputSchema.parse(input))
  .handler(async ({ data }): Promise<LiveResult> => {
    const gatewayKey = process.env["LOVABLE_API_KEY"];
    const connectionKey = process.env["UDC_RAILRADAR_API_KEY"];

    if (!gatewayKey || !connectionKey)
      return {
        train: null,
        error: "The RailRadar connection is unavailable. Please try again later.",
        status: 503,
        code: "CONNECTION_UNAVAILABLE",
      };

    try {
      const url = `${GATEWAY_URL}/v1/trains/${encodeURIComponent(data.number)}/live?date=${encodeURIComponent(data.date)}&haltsOnly=false`;

      const response = await fetch(url, {
        headers: {
          Authorization: `Bearer ${gatewayKey}`,
          "X-Connection-Api-Key": connectionKey,
        },
        signal: AbortSignal.timeout(20000),
        redirect: "manual",
      });

      const body: unknown = await response.json();

      const envelope = z
        .object({
          success: z.boolean().optional(),
          error: z
            .object({
              code: z.string().optional(),
              message: z.string().optional(),
            })
            .optional(),
          data: z.unknown().optional(),
        })
        .safeParse(body);

      if (
        !response.ok ||
        !envelope.success ||
        envelope.data.success === false
      ) {
        const providerError = envelope.success
          ? envelope.data.error
          : undefined;

        const code = providerError?.code ?? `HTTP_${response.status}`;

        console.error(
          "RailRadar request failed",
          response.status,
          JSON.stringify(body),
        );

        const explanations: Record<string, string> = {
          TRAIN_NOT_FOUND: "Train not found. Check the five-digit train number.",
          TRAIN_NOT_RUNNING:
            "This train does not depart on the selected date. Choose its journey start date.",
          HISTORICAL_NOT_INCLUDED:
            "RailRadar does not include this historical journey in your plan.",
          UNAUTHORIZED:
            "RailRadar rejected the connection credentials. Update the connection to continue.",
          FORBIDDEN:
            "RailRadar access is unavailable. Check your RailRadar subscription.",
        };

        const error =
          response.status === 429
            ? "RailRadar’s request limit has been reached. Try again later or check your RailRadar plan."
            : explanations[code] ??
              providerError?.message ??
              "RailRadar could not return this journey. Please try again later.";

        return {
          train: null,
          error,
          status: response.status,
          code,
        };
      }

      const parsed = railRadarSchema.safeParse(envelope.data.data);

      if (!parsed.success) {
        console.error(
          "RailRadar returned an unsupported response",
          parsed.error.message,
        );

        return {
          train: null,
          error: "RailRadar returned incomplete journey information. Please try again later.",
          status: 502,
          code: "INVALID_RESPONSE",
        };
      }

      return {
        train: mapRailRadar(parsed.data),
        error: null,
        status: 200,
        code: null,
      };
    } catch (error) {
      console.error(
        "RailRadar network failure",
        error instanceof Error ? error.name : "Unknown",
      );

      return {
        train: null,
        error: "Unable to reach RailRadar right now. Please try again.",
        status: 503,
        code: "NETWORK_ERROR",
      };
    }
  });
