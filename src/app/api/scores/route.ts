import { NextRequest, NextResponse } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(req: NextRequest) {
  try {
    const supabase = await getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json(
        { error: "Score API requires Supabase authentication" },
        { status: 404 }
      );
    }

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Authentication required" },
        { status: 401 }
      );
    }

    const body = await req.json();
    const {
      partyId,
      gameId,
      roundNumber = 1,
      scoreValue = 0,
      metadata = {},
    } = body as {
      partyId?: string;
      gameId?: string;
      roundNumber?: number;
      scoreValue?: number;
      metadata?: Record<string, unknown>;
    };

    if (!partyId || !gameId || typeof scoreValue !== "number" || !Number.isFinite(scoreValue)) {
      return NextResponse.json(
        { error: "Invalid partyId, gameId, or scoreValue" },
        { status: 400 }
      );
    }

    const { data, error } = await supabase.rpc("submit_party_score", {
      p_party_id: partyId,
      p_game_id: gameId,
      p_round_number: roundNumber,
      p_score_value: scoreValue,
      p_metadata: metadata,
    });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ score: data });
  } catch (err) {
    console.error("[/api/scores] Error:", err);
    return NextResponse.json(
      { error: "Failed to record score" },
      { status: 500 }
    );
  }
}
