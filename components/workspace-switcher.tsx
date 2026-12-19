'use client'

import { useWorkspace } from '@/components/workspace-context'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

type Choice = { id: string; name: string }

function WorkspaceSelect({ label, selected, options, placeholder, onChange }: {
  label: string
  selected?: Choice
  options?: Choice[]
  placeholder: string
  onChange: (id: string) => void
}) {
  return <Select value={selected?.id ?? null} onValueChange={value => { if (value) onChange(value) }}
    items={(options ?? []).map(item => ({ value: item.id, label: item.name }))} disabled={!options?.length}>
    <SelectTrigger aria-label={selected ? `${label}, ${selected.name}` : label} title={selected?.name} className="min-w-0 flex-1 sm:w-44 sm:flex-none">
      <SelectValue className="min-w-0">
        <span className="block min-w-0 flex-1 truncate">{selected?.name ?? placeholder}</span>
      </SelectValue>
    </SelectTrigger>
    <SelectContent alignItemWithTrigger={false} className="w-max max-w-[min(24rem,var(--available-width))] min-w-(--anchor-width)">
      <SelectGroup>{options?.map(item => (
        <SelectItem key={item.id} value={item.id} className="[&>span]:min-w-0">
          <span className="min-w-0 wrap-anywhere whitespace-normal">{item.name}</span>
        </SelectItem>
      ))}</SelectGroup>
    </SelectContent>
  </Select>
}

export function WorkspaceSwitcher() {
  const { organization, leagues, league, seasons, season, changeLeague, changeSeason } = useWorkspace()
  if (!organization) return null
  return <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:ml-auto sm:w-auto" aria-label="Current workspace">
    <WorkspaceSelect label="Workspace league" selected={league} options={leagues.data} onChange={changeLeague}
      placeholder={leagues.isLoading ? 'Loading leagues…' : leagues.data?.length ? 'Choose league' : 'No leagues'} />
    <WorkspaceSelect label="Workspace season" selected={season} options={league ? seasons.data : undefined} onChange={changeSeason}
      placeholder={!league ? 'Choose a league first' : seasons.isLoading ? 'Loading seasons…' : seasons.data?.length ? 'Choose season' : 'No seasons'} />
  </div>
}
