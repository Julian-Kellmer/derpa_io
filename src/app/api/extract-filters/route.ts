import { extractFilters } from "@/lib/extract-filters";
import { NextRequest } from "next/server";

export async function POST(request: NextRequest) {
    const { prompt } = await request.json();
    const filters = await extractFilters(prompt);
    return Response.json({ filters });
}