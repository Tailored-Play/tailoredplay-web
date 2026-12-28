---
name: unity-web-bridge
description: Contract between the TailoredPlay website and its Unity WebGL games - events, SendMessage calls, ordering and known gaps. Use when changing UnityGameCanvas, party events, ads, scores or multiplayer transport in web/.
---

# Unity and web bridge

Unity side (read only): `unity-framework/Packages/com.tailored.web/Runtime/WebBridge/` and `Runtime/Multiplayer/WebBridgeMultiplayerBackend.cs`.
Web side: `src/components/unity/UnityGameCanvas.tsx`, types in `src/types/database.ts`.

**Unity to web**, window event `TailoredUnityEvent`: `OnUnityReady`, `PublishRelayCode`, `SubmitScore`, `RequestCommercialBreak`, `RequestRewardedAd`, `NotifyGameEnded`, `BroadcastPartyEvent`.

**Web to Unity**, `SendMessage("TailoredManager", ...)`: `InitializeSession`, `ReceivePartyMembers`, `ReceiveRelayCode`, `ReceivePartyEvent`, `UpdateAdStatus`, `PauseForExternalAd`, `ResumeFromAd`, `CompleteRewardedAd`, `SetKeyboardCapture`.

## Rules
- Unity pauses itself before asking for an ad. Always answer with `ResumeFromAd` or `CompleteRewardedAd`, or the game stays frozen.
- Messages sent before the Unity instance exists are dropped. Queue anything that matters.
- The web sends `ReceivePartyMembers` when someone joins or leaves.
- Party events carry gameplay, including a host heartbeat every second. Never reload page data because of one.
- Party events must keep their order and reach every device. `src/lib/realtime/ordered-events.ts` does this in Supabase mode and ignores messages from an earlier round. Do not return them to the sender: only actions are filtered by sender in Unity.
- Only the host may end the round or change the party state.
- Changing an event name or payload needs a matching framework change, which belongs to the framework thread.
