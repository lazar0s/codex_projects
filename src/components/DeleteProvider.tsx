import { createContext, useContext, useState, type ReactNode } from "react";
import {
  referencedBy,
  restoreDeleted,
  softDeleteSong,
  softDeleteSetlist,
  softDeleteBand,
} from "../db/repository";
import type { EntityType } from "../types/models";

type Remove = (
  type: EntityType,
  item: { id: string; version: number },
  label: string,
) => Promise<boolean>;
const DeleteContext = createContext<Remove>(async () => false);
export const useDeleteItem = () => useContext(DeleteContext);

export function DeleteProvider({
  children,
  confirm,
  report,
}: {
  children: ReactNode;
  confirm: boolean;
  report: (text: string, tone: "error") => void;
}) {
  const [last, setLast] = useState<{
    type: EntityType;
    id: string;
    version: number;
    message: string;
  }>();
  const remove: Remove = async (type, item, label) => {
    try {
      const lists = type === "song" ? await referencedBy(item.id) : [];
      const impact = lists.length ? " Used in " + lists.join(", ") + "." : "";
      if (confirm && !window.confirm("Delete “" + label + "”?" + impact))
        return false;
      await {
        song: softDeleteSong,
        band: softDeleteBand,
        setlist: softDeleteSetlist,
      }[type](item.id);
      setLast({
        type,
        id: item.id,
        version: item.version + 1,
        message: "Deleted “" + label + "”." + impact,
      });
      return true;
    } catch {
      report("Delete failed. Check local storage and try again.", "error");
      return false;
    }
  };
  return (
    <DeleteContext.Provider value={remove}>
      {children}
      {last && (
        <div
          role="status"
          className="fixed z-[80] left-4 right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] mx-auto flex max-w-lg items-center gap-4 rounded-xl border border-white/15 bg-slate-900 p-4 text-sm text-white shadow-xl"
        >
          <span className="flex-1 max-h-24 overflow-auto">{last.message}</span>
          <button
            className="font-bold text-amber-400"
            onClick={async () => {
              try {
                await restoreDeleted(last.type, last.id, last.version);
                setLast(undefined);
              } catch {
                report(
                  "Could not undo this deletion. The item may have changed.",
                  "error",
                );
              }
            }}
          >
            Undo
          </button>
          <button aria-label="Dismiss undo" onClick={() => setLast(undefined)}>
            Dismiss
          </button>
        </div>
      )}
    </DeleteContext.Provider>
  );
}
