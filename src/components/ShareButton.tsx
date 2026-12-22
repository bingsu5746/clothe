import { useState } from "react";
import type { Item } from "../../shared/types";
import { shareOutfit } from "../lib/shareOutfit";
import { Button, type ButtonSize } from "./Button";
import { ShareIcon } from "./icons";
import { toast } from "./Toast";

/** 코디를 사진 한 장으로 만들어 공유(또는 내려받기) */
export function ShareButton({ title, items, size }: { title: string; items: Item[]; size?: ButtonSize }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size={size}
      aria-label={`"${title}" 코디 사진으로 공유`}
      title="사진으로 공유"
      icon={<ShareIcon size={18} />}
      loading={busy}
      disabled={!items.length}
      onClick={async () => {
        setBusy(true);
        try {
          const r = await shareOutfit(title, items);
          if (r === "downloaded") toast("코디 사진을 내려받았어요");
        } catch (e) {
          toast.error((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      공유
    </Button>
  );
}
