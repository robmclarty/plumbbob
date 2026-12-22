# PlumbBob distribution: Analysis 23, differential evaluation at the human fork

> Question: DHH describes a useful way to work with agents: offer a few real options and let
> the person choose by comparison rather than by articulating every requirement in advance.
> Where does that belong in plumbbob, what would it look like over ACP, and is some of it
> already storyboard's job?
>
> Date: 2026-12-13. Status: a sketch, not a plan. Companions:
> [`14-acp-host-and-polished-ux.md`](./14-acp-host-and-polished-ux.md) (the ACP host and the
> pause), [`17-proof-reach-and-research.md`](./17-proof-reach-and-research.md) (research before
> a plan), [`19-orchestrating-the-orchestrator.md`](./19-orchestrating-the-orchestrator.md)
> (candidate builders and deterministic selection), and
> [`21-acp-runciter-numen-and-the-board.md`](./21-acp-runciter-numen-and-the-board.md) (the
> click's trust boundary). Storyboard's research lenses are its
> `docs/specs/research_lenses.md`.
>
> Source: DHH on the Lex Fridman podcast, episode 501, around the discussion of vague intent,
> iterative design and choosing among three options:
> <https://www.youtube.com/watch?v=NYFGCESmikA>.

## The answer in one screen

**Differential evaluation means choosing among a small set of real alternatives instead of
accepting the first coherent proposal.** The agent supplies the options and their evidence.
The person supplies the judgement that the options alone cannot contain. Two or three is the
usual bound; a larger set belongs back in research.

This belongs at genuine forks, not at every step. It is most useful when the person knows
what they like when they see it, but cannot yet write a complete specification. It is a poor
fit when a proof already settles the answer, when producing the options costs more than the
decision is worth, or when the alternatives differ only in wording.

Storyboard owns the early fork: which problem, scope or product direction deserves a plan.
PlumbBob owns the later fork: which design, decomposition or reversible implementation should
enter a plan that already has a frame. ACP is one surface for making the choice. It changes no
authority.

**Choosing an option is not approving its implementation.** The choice updates the brief or
the plan. The existing plan approval, step pause and latch still decide what lands
([C6 (no-advance-verb)](../docs/decisions.md#c6)).

## What an option carries

An option is more than a name in a menu. It carries enough evidence for a person to compare
it with the alternatives:

- the approach in a sentence, and what it deliberately leaves out;
- an artifact where one helps: a sketch, a small diff, a scenario, a benchmark or a walking
  tour of the change;
- the tradeoffs the agent can state without pretending to know the person's taste;
- what was checked, with the result, and what remains unknown;
- the source of the option, whether a model, a person, a spike or prior art.

The CLI renders the deterministic facts, as it does for the Readout
([D80 (cli-renders-model-relays)](../docs/presentation.md)). The model may explain and
recommend. Neither a recommendation nor a critic's preference counts as a proof.

A proof can eliminate an invalid option before the person sees it. It should not manufacture
a product decision for the person. "Which of these two interfaces is easier to understand" is
a human fork. "Which candidate passes `pnpm check`" is a command.

## Where the forks live

| Stage | A good differential question | What the choice changes |
| --- | --- | --- |
| Storyboard alignment | Do we want the small local tool, the shared service, or the adapter to an existing one? | The frame and what the work is not |
| PlumbBob planning | Should this be one module with a narrow interface, or two modules behind a protocol? | Decisions, steps, seams and stops in `intent.md` |
| A spike | Which of these two implementations actually feels right or performs better? | Evidence in `research.md`, then a plan amendment |
| A build step | Which valid candidate should the builder use as its starting point? | The builder's input, not the checkpoint |
| A stop card | Did the result reveal a blocker, a tangent or a pivot? | The existing stop decision, with no new move required |

Storyboard already works broad before tight and asks the question that cuts the most
uncertainty. Differential evaluation gives it a way to present two contrasting frames when
asking another abstract question would be weaker. It does not mean generating three complete
`keyframes.md` files and asking for blind acceptance. The alternatives belong in the
interview record, and the person's answer is what reaches the draft.

PlumbBob already has the later machinery: research before a plan, spikes, candidate builders,
proof commands, evidence files and stop cards. The addition is a human-facing comparison at
the right moment, not another orchestration tier.

## ACP: a choice and a grant are different messages

Analysis 14 maps the step pause to `session/request_permission`. A design fork should not
silently become the same operation. A person choosing "the service, not the plugin" has not
said "merge the service implementation."

The preferred mapping is:

1. The agent or CLI presents the alternatives and their artifacts.
2. An ACP form, where the client supports one, asks the person to pick or reject the
   alternatives. A typed command is the fallback.
3. The CLI records the choice and updates the brief or plan through the ordinary editing
   path. No step advances.
4. The revised plan or step reaches its own pause. Only that pause asks for approval.

A permission dialog may still be the practical rendering for a fork in a client with no form
affordance. If it is used, its answer selects the option and stops. It cannot also land the
step, fire the next run or grant a standing preference. Analysis 21's tests for a headless
client apply unchanged.

`plumbbob.status/1` can grow an additive description of the alternatives if a real ACP spike
needs it. The CLI remains their source. An agent returns candidates and evidence through its
envelope; it cannot insert a new move that advances the loop. A user-fired `choose` move would
amend the plan, never checkpoint it.

This is a design to test in the ACP spike, not a schema to add speculatively. First find out
whether Zed presents a useful comparison form, whether three options and their evidence fit,
and whether the text fallback is clearer.

## Where it earns its cost

**Review the fork in proportion to criticality and reversibility.** Options are cheap
thinking aids when their effects are easy to undo. They are not a substitute for stronger
proof where a wrong choice would be expensive or irreversible.

Good conditions:

- two or three approaches differ in a way the person can actually evaluate;
- the uncertainty is about product shape, architecture, workflow or taste;
- a small artifact would settle more than another abstract question;
- the rejected option can be recorded without carrying it forward as permanent scope.

Poor conditions:

- the first option already meets every constraint and no material tradeoff remains;
- a deterministic proof can make the selection;
- producing three implementations would cost more than building the chosen one twice;
- the person is being asked to choose among security postures they already declared as
  Constraints;
- the menu is being used to hide an unanswered research question.

The record keeps the options considered, the evidence and the reason for the choice. It does
not turn every rejected idea into a park. The point of a bounded comparison is to let the
alternatives end.

## Relationship to model tournaments

Analysis 19's `crew-builder` can already generate candidates and select one by proof or by a
model tournament. That is machine-facing differential evaluation. It answers a different
question from this note.

| Who selects | What decides | Where it belongs |
| --- | --- | --- |
| A command | Whether each candidate meets the proof | `crew-builder`'s `proof` flow, Checkride, scenarios |
| A model judge | A preference the prompt and rubric define | A tournament, advisory unless a deterministic gate also passes |
| A person | A product, design or taste tradeoff the proof cannot contain | Storyboard, a plan fork, a spike or a stop card |

A person should never be asked to rerank candidates that a command has already rejected. A
model should not be left to choose the product direction merely because all candidates pass
the tests.

## Recommended next evidence

Before specifying a feature, try one real fork in each place:

1. **Storyboard:** two contrasting frames for a small project, recorded in the interview,
   with the person free to reject both. Did the comparison produce a clearer frame than the
   ordinary question sequence?
2. **PlumbBob:** two designs for one step, each with a small artifact and the same proof. Did
   the person make a better or faster decision, and did the plan record why?
3. **ACP:** the same two options in Zed, first as a form if available and then as text. Did
   the client keep the choice distinct from the subsequent approval?

Measure decision quality and attention, not the number of options generated. If the first
option keeps winning without adding information, stop producing the others.

## Open

1. Which storyboard lens owns alternative frames, and how are they represented in its log?
2. Does a plumbbob fork live in `research.md`, in the step's note, or in a small artifact of
   its own? Lean: use the existing research and evidence records first.
3. Which ACP interaction presents a choice without reading as a grant, in Zed and in one
   other client?
4. Does `plumbbob.status/1` need an `alternatives` field, or can the existing questions and
   evidence carry the spike?
5. When should a fork be offered by default? Lean: only when a planner or person names a real
   uncertainty, never once per step.
6. What belongs in the record of the rejected options, so the reasoning survives without
   turning them into future work?
