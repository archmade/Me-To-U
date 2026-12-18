import { useState } from "react";
import Button from "../../components/Button";
import Field from "../../components/Field";
import Notice from "../../components/Notice";
import Spinner from "../../components/Spinner";
import { ArrowRight, Heart, Lock, Users } from "../../components/Icons";

export default function SpaceStep({ onCreate, onBack, creating, error }) {
  const [name, setName] = useState("");

  function handleSubmit(event) {
    event.preventDefault();
    if (creating) return;
    onCreate(name);
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-4">
      {error ? <Notice tone="error">{error}</Notice> : null}

      <div className="rounded-2xl border border-white/80 bg-gradient-to-br from-blush-50/80 to-lilac-50/70 px-4 py-4">
        <div className="flex items-center gap-3">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-white/70 ring-1 ring-white">
            <Heart className="size-5 text-blush-500" />
          </span>
          <div>
            <p className="text-[13px] font-medium text-plum-800">
              A room for two
            </p>
            <p className="mt-0.5 text-[11.5px] leading-relaxed text-plum-500">
              Only you and the person who accepts your invitation can ever
              enter it.
            </p>
          </div>
        </div>
      </div>

      <Field
        label="Name your space"
        name="space-name"
        type="text"
        icon={Heart}
        placeholder="Our little world"
        hint="Optional"
        maxLength={60}
        value={name}
        onChange={(event) => setName(event.target.value)}
        disabled={creating}
      />

      <Button type="submit" size="lg" disabled={creating} className="w-full">
        {creating ? <Spinner /> : null}
        {creating ? "Creating your space…" : "Create our private space"}
        {creating ? null : <ArrowRight className="size-4" />}
      </Button>

      <div className="flex items-center justify-center gap-2 text-[10.5px] text-plum-400">
        <Lock className="size-3" />
        <span>Database-enforced privacy, not just a hidden screen</span>
        <Users className="size-3" />
      </div>

      {onBack ? (
        <Button
          type="button"
          variant="quiet"
          onClick={onBack}
          disabled={creating}
          className="w-full"
        >
          Back
        </Button>
      ) : null}
    </form>
  );
}
