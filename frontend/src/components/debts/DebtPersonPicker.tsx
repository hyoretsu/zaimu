import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { LuChevronDown, LuPlus, LuUserRound } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/Popover";
import { ScrollArea } from "@/components/ui/ScrollArea";
import { Skeleton } from "@/components/ui/Skeleton";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import { compareDebtPersonNames } from "@/lib/debt-split";
import { showToast } from "@/stores";
import { useDebtPeople } from "./use-debt-people";

export function DebtPersonPicker({
	disabled,
	excludedIds = [],
	label = "Pessoa",
	noneLabel,
	ownerId,
	onValueChange,
	required,
	value,
}: {
	disabled?: boolean;
	excludedIds?: string[];
	label?: string;
	/** When set, adds an option that clears the selection (value "") with this label. */
	noneLabel?: string;
	ownerId?: string;
	onValueChange: (personId: string) => void;
	required?: boolean;
	value?: string;
}) {
	const [open, setOpen] = useState(false);
	const [search, setSearch] = useDebouncedInput("", () => undefined);
	const { createPerson: createDebtPerson, isPending, people } = useDebtPeople(ownerId);
	const selected = people.find(person => person.id === value);
	const availablePeople = people.filter(person => person.id === value || !excludedIds.includes(person.id));
	const normalizedSearch = search.trim().toLocaleLowerCase("pt-BR");
	const filtered = availablePeople
		.filter(person => person.name.toLocaleLowerCase("pt-BR").includes(normalizedSearch))
		.toSorted((left, right) => compareDebtPersonNames(left.name, right.name));
	const exact = people.find(person => person.name.toLocaleLowerCase("pt-BR") === normalizedSearch);
	const createPerson = useMutation({
		meta: { cacheOperations: ["debt"] },
		mutationFn: (name: string) => createDebtPerson(name),
		onError: error =>
			showToast(error instanceof Error ? error.message : "Pessoa não criada.", "negative"),
		onSuccess: async person => {
			onValueChange(person.id);
			setSearch("");
			setOpen(false);
			showToast(`Pessoa “${person.name}” adicionada.`, "positive");
		},
	});
	const choose = (personId: string) => {
		if (personId !== value && excludedIds.includes(personId)) {
			showToast("Essa pessoa já participa do rateio.", "negative");
			return;
		}
		onValueChange(personId);
		setSearch("");
		setOpen(false);
	};
	const createOrSelect = () => {
		if (!search.trim()) return;
		if (exact) choose(exact.id);
		else createPerson.mutate(search.trim());
	};

	return (
		<div className="grid max-w-full min-w-0 gap-2">
			<p className="text-sm font-medium">
				{label} {required ? <span className="text-destructive">*</span> : null}
			</p>
			<Popover onOpenChange={setOpen} open={open}>
				<PopoverTrigger asChild>
					<Button
						aria-label="Selecionar pessoa da dívida"
						className="h-auto min-h-10 w-full max-w-full min-w-0 cursor-pointer justify-between rounded-2xl px-3 py-2 font-normal"
						disabled={disabled}
						type="button"
						variant="outline"
					>
						<span className="flex min-w-0 flex-1 items-center gap-2">
							<LuUserRound className="shrink-0" />
							<span
								className={
									selected || (noneLabel && !value)
										? "min-w-0 truncate"
										: "text-muted-foreground min-w-0 truncate"
								}
							>
								{selected?.name ?? (noneLabel && !value ? noneLabel : "Selecione uma pessoa")}
							</span>
						</span>
						<LuChevronDown className="text-muted-foreground shrink-0" />
					</Button>
				</PopoverTrigger>
				<PopoverContent
					align="start"
					className="w-(--radix-popover-trigger-width) min-w-72 gap-3 p-3"
					portal={false}
				>
					<div className="flex gap-2">
						<Input
							autoComplete="name"
							name="debt-person-search"
							onChange={event => setSearch(event.currentTarget.value)}
							onKeyDown={event => {
								if (event.key !== "Enter") return;
								event.preventDefault();
								createOrSelect();
							}}
							placeholder="Ex: Nome da pessoa"
							type="text"
							value={search}
						/>
						<Button
							aria-label={exact ? "Selecionar pessoa" : "Adicionar pessoa"}
							className="cursor-pointer"
							disabled={!search.trim() || createPerson.isPending}
							onClick={createOrSelect}
							size="icon"
							type="button"
						>
							<LuPlus />
						</Button>
					</div>
					<ScrollArea className="h-48 pr-3">
						{isPending ? (
							<div className="grid gap-2">
								{[1, 2, 3].map(item => (
									<Skeleton className="h-10" key={item} />
								))}
							</div>
						) : (
							<div className="grid gap-1">
								{noneLabel && (
									<Button
										className="cursor-pointer justify-start font-normal"
										onClick={() => choose("")}
										type="button"
										variant={!value ? "secondary" : "outline"}
									>
										<span className="truncate">{noneLabel}</span>
									</Button>
								)}
								{filtered.map(person => (
									<Button
										className="cursor-pointer justify-start font-normal"
										key={person.id}
										onClick={() => choose(person.id)}
										type="button"
										variant={value === person.id ? "secondary" : "outline"}
									>
										<LuUserRound />
										<span className="truncate">{person.name}</span>
									</Button>
								))}
							</div>
						)}
					</ScrollArea>
				</PopoverContent>
			</Popover>
		</div>
	);
}
