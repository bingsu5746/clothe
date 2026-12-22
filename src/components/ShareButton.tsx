import { useState } from "react";
import type { Item } from "../../shared/types";
import { shareOutfit } from "../lib/shareOutfit";
import { Button, IconButton, type ButtonSize } from "./Button";
import { ShareIcon } from "./icons";
import { toast } from "./Toast";

/** 코디를 사진 한 장으로 만들어 공유(또는 내려받기) */
export function ShareButton({ title, items, size, iconOnly }: { title: string; items: Item[]; size?: ButtonSize; iconOnly?: boolean }) {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const r = await shareOutfit(title, items);
      if (r === "downloaded") toast("코디 사진을 내려받았어요");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  // 좁은 카드(버튼이 이미 두 개)에서는 아이콘만 — 글자 버튼 세 개는 폰 너비를 넘친다
  if (iconOnly)
    return (
      <IconButton label={`"${title}" 코디를 사진으로 공유`} variant="filled" loading={busy} disabled={!items.length} onClick={() => void run()}>
        <ShareIcon size={18} />
      </IconButton>
    );
  return (
    <Button size={size} aria-label={`"${title}" 코디 사진으로 공유`} title="사진으로 공유" icon={<ShareIcon size={18} />} loading={busy} disabled={!items.length} onClick={() => void run()}>
      공유
    </Button>
  );
}
