"use client";

import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from "@/components/ui/dialog";
import { leagueRequest } from "@/lib/league-client";
import { websiteUrl } from "@/lib/league-website";

type Display = {
  id: string;
  paired: boolean;
  createdAt: string;
  expiresAt: string;
};

export function VenueDisplays({ gameId, published }: { gameId: string; published?:boolean }) {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [invite, setInvite] = useState<{ id: string; link: string } | null>(
    null,
  );
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const path = "games/" + gameId + "/live/displays";
  const url = websiteUrl() + "/scoreboard/" + gameId;
  const list = useQuery({
    queryKey: ["league", path],
    queryFn: () => leagueRequest<Display[]>(path, client),
    enabled: open,
    refetchOnMount: "always",
    refetchInterval: open ? 5000 : false,
    staleTime: 0,
    gcTime: 0,
  });
  async function issue(launch = false) {
    if(launch && published){window.open(url+'?public=1','_blank','noopener,noreferrer');return}
    const tab = launch ? window.open("about:blank", "_blank") : null;
    if (tab) tab.opener = null;
    setPending(true);
    setMessage("");
    try {
      const grant = await leagueRequest<{ id: string; code: string }>(
        path,
        client,
        "POST",
        {},
      );
      const link = url + "#pair=" + encodeURIComponent(grant.code);
      if (tab) tab.location.replace(link);
      else {
        setOpen(true);
        setInvite({ id: grant.id, link });
      }
      if (open) void list.refetch();
    } catch (error) {
      tab?.close();
      setOpen(true);
      setMessage((error as Error).message);
    } finally {
      setPending(false);
    }
  }
  async function revoke(id: string) {
    if (!window.confirm("Disconnect this display and revoke its link?")) return;
    try {
      await leagueRequest(path + "/" + id, client, "DELETE", {});
      if (invite?.id === id) setInvite(null);
      await list.refetch();
    } catch (error) {
      setMessage((error as Error).message);
    }
  }
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() => void issue(true)}
      >
        Scoreboard
      </Button>
      <Dialog
        open={open}
        onOpenChange={(value) => {
          setOpen(value);
          setInvite(null);
          setMessage("");
        }}
      >
        <DialogTrigger render={<Button variant="outline" size="sm" />}>
          Share display
        </DialogTrigger>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Venue displays</DialogTitle>
            <DialogDescription>
              Pair a TV or projector for this game only. Each private link works
              once for 10 minutes. A paired display lasts up to 12 hours.
            </DialogDescription>
          </DialogHeader>
          <Button disabled={pending} onClick={() => void issue()}>
            Create pairing link
          </Button>
          {invite && !list.data?.find((g) => g.id === invite.id)?.paired && (
            <div className="grid justify-items-center gap-3">
              <QRCodeSVG
                value={invite.link}
                size={184}
                marginSize={4}
                title="Pair venue display"
              />
              <input
                className="w-full rounded border p-2 text-sm"
                aria-label="Private pairing link"
                value={invite.link}
                readOnly
                onFocus={(e) => e.target.select()}
              />
              <Button
                variant="outline"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(invite.link);
                    setMessage("Link copied.");
                  } catch {
                    setMessage("Select the link and copy it manually.");
                  }
                }}
              >
                Copy link
              </Button>
            </div>
          )}
          {message && <p role="status">{message}</p>}
          {list.isError && <p role="alert">Could not load displays.</p>}
          {list.data?.map((item, i) => (
            <div
              key={item.id}
              className="flex items-center justify-between border-t pt-2 text-sm"
            >
              <span>
                {item.paired ? "Connected" : "Waiting"} ·{" "}
                {new Date(item.createdAt).toLocaleTimeString()} · #
                {list.data.length - i}
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void revoke(item.id)}
              >
                Revoke
              </Button>
            </div>
          ))}
        </DialogContent>
      </Dialog>
    </>
  );
}
