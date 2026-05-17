# Built — Philosophy & Design

*Companion to the v0.0 spec. Why we're building this, the reasoning behind the key decisions, and what we're betting on.*

---

## How we got here

The conversation started somewhere small. There's no Thingiverse for FreeCAD. The official solution is a 5GB GitHub repo with a Python macro on top — functional, but 2012-grade UX in a 2026 world. Browsing FreeCAD-library is like using `apt` without `apt search`. The community has been quietly accepting this for years.

A natural first reaction is: "someone should build a Thingiverse for FreeCAD." But every previous attempt at exactly this has failed or pivoted. Ondsel built the closest thing — Ondsel Lens — and shut down in late 2024 after burning through VC funding without finding a sustainable model. Wikifactory pivoted from collaborative hardware to enterprise PLM. CadHub stalled around 2021. GrabCAD got acquired and frozen. The pattern is so reliable it's a warning: centralized maker sites don't survive.

So the question shifted from "how do we build a better Thingiverse" to "why does every Thingiverse die, and what would a thing look like that *doesn't* die?"

The answer that emerged: federation. Not because federation is fashionable, but because federation is the only architecture where the community's work outlives any single party's interest in hosting it. The Fediverse exists. ActivityPub works. We can stop pretending centralized platforms are stable infrastructure.

But federation alone isn't enough. Mastodon spent five years as a "geek thing" before Twitter's implosion gave it mainstream visibility. The maker community has no equivalent forcing function — Thingiverse is mediocre, not catastrophic. So federation has to be paired with a user experience that wins on its own merits, not just ideological ones.

That's the project. Built.

---

## The two problems

Most of the design tension in this project comes from a single insight: **there are actually two problems here, and they need different solutions joined cleanly.**

### Problem 1: The commons must survive

The substrate. The data layer. The protocol. The infrastructure question.

What does it mean for the FreeCAD community's collective design work to be durable for decades? It can't depend on any single company, any single domain, any single founder's interest, any single funding source, any single hosting provider. It can't depend on any one government's posture toward open-source content. It can't depend on any one license being enforced. It must survive bus factors of 1, instances going dark, lawyers showing up, founders losing interest, money running out.

This is an infrastructure problem. The answer involves:

- Federated protocol so no single instance is critical
- Content-addressed storage so files are verifiable regardless of where they're hosted
- Replication mechanisms so loss of any one node doesn't lose content
- Open governance so the protocol itself can't be captured
- Permissive but well-defined licensing so content can move freely

This is the "Built network" — the substrate that any user-facing product can be built on top of, including ours.

### Problem 2: The experience must seduce

The product. The frontend. The thing people actually open and use. The adoption question.

What does it mean for a maker to find a model and go "oh, that's nice, let me grab that"? For them to remix something and have the attribution chain just work? For them to share what they built and have it land in front of the right audience? For them to discover a designer they didn't know existed and start following their work?

This is a UX problem. The answer involves:

- Onboarding that takes 5 minutes from landing to first publish
- Search that actually finds things across the network
- Discovery that surfaces quality without requiring a social graph
- Social signals (likes, builds, pins, remixes) that work the way humans expect
- A 3D viewer that loads fast and renders models well
- License clarity that doesn't require a law degree
- A design language that feels like a maker site, not a CAD tool

This is "Built the website" — one product among many that could exist on the substrate. Ours is the first. Others will follow.

### Why both, and why now

A protocol without a product is a research paper. ActivityPub existed years before Mastodon and was largely irrelevant outside of academic circles. ForgeFed has existed since 2019 and is barely deployed. The Fediverse without Mastodon would be a footnote. Protocols need a flagship product to make them real.

A product without a protocol is the next Thingiverse. It gets users, it grows, and then it dies — gets acquired, pivots, stagnates, runs out of money, and takes the community's work with it. The community remembers Thingiverse, and they're not going to commit deeply to "Built the website" without a story for what happens when Built the website inevitably has its bad year.

Build both. The protocol is the answer to "why should I trust this." The product is the answer to "why should I use this." Neither works without the other.

---

## The philosophy

Some principles are non-negotiable. They shape every design decision.

**The commons is the goal, not the means.** Built exists to make the maker commons more valuable, more durable, and more accessible. It is not a startup that incidentally serves the commons. The commons comes first; Built is one expression of it.

**No capture.** The protocol must not be sellable. The reference instance must not have privileged status. The foundation must not be acquirable. Token economics are off the table. Premium features that gate community access are off the table. The architecture of the project makes capture structurally difficult, not just normatively wrong.

**Federation is invisible to users who don't care.** A user shouldn't need to understand instances, inboxes, ActivityPub, or anything else to use Built. They sign up, they upload, they discover, they remix. The federation is plumbing. The user experience must feel like a normal modern website, not a Mastodon onboarding tutorial. Complexity lives in the protocol, not the product.

**Compatibility over purity.** Built is not interested in being a pristine ActivityPub implementation. It's interested in being followable from Mastodon, embeddable in normal social media, indexable by Google, fetchable by old HTTP clients. Every architectural decision is checked against "does this break compatibility with the existing ecosystem?" — and if it does, the bar to keep it is very high. Federation is leverage, not religion.

**License clarity is community infrastructure.** Models without clear licenses are unusable for commercial work, and commercial use is what sustains long-term creator participation. SPDX identifiers, mandatory license fields, visible badges, filter-by-license search. This isn't pedantry — it's how the commons stays alive.

**The user owns their data, always.** Account migration must work. Data export must work. If a user wants to leave Built and move to another instance, they take their identity, their followers, their models, and their history with them. This isn't a feature; it's a property of the architecture. The cost of leaving must be near-zero, which paradoxically is what makes people stay.

**Attribution is sacred.** Remixes link to their parents. Lineage is visible. Builds credit the designer. Designers can see who built what they made. The social rewards of being a generous designer must be visible, durable, and federated. This is how good behavior compounds.

**Honest about the limits.** Built does not solve fabrication. It doesn't solve quality assurance. It doesn't replace forums or chat or the long tail of FreeCAD workflow problems. It does one thing — be the commons + the discovery layer — and tries to do it well. Adjacent problems are someone else's project.

---

## Key design decisions and why

### Federation from day one, not retrofitted later

Retrofitting federation onto a centralized application is one of the most painful refactors in software. Mastodon's whole codebase still bears scars from its StatusNet migration. Lemmy rebuilt its data model three times. The patterns that make federation work — stable URIs everywhere, signed activities, actor-centric data model, content-addressed objects, eventual consistency tolerance — must be load-bearing from commit one.

The alternative — "build centralized first, federate later" — is what every well-meaning project chooses and then never recovers from. Better to take the upfront complexity than to discover six months in that the data model is wrong and the URIs are unstable and the customers are already there.

### Person actors, not Project actors

We considered making each model its own ActivityPub Actor, which would have enabled "follow this specific gridfinity drawer." We rejected it because it broke the Mastodon bridge. A Mastodon user can follow a Person and see their posts; they can't meaningfully follow a non-Person actor. Project-as-Actor would have been a feature that worked only within Built — bought at the cost of the social ecosystem we're trying to piggyback on.

The "follow this model for updates" use case is better served by the Pin activity, which gives you notifications AND replicates the content to your instance. Strictly more useful, and free.

This decision generalizes: every architectural call gets checked against the Mastodon-bridge test. Federation is leverage on an existing ecosystem, not a parallel universe.

### IPFS as the content layer

Content addressing isn't a buzzword for Built — it's the answer to "what happens when an instance dies?" If files are addressed by hash, any instance that has the file can serve it, regardless of who originally hosted it. Pinning becomes meaningful: "this instance has committed to keeping this file" maps directly onto IPFS pin semantics.

We considered making storage pluggable in v0.1 (S3, GitHub, local FS, whatever an operator wants). Rejected for now. Pluggable storage in v0.1 would be over-engineering — every decision multiplies test cases, documentation, edge cases. One backend, one set of semantics, one debugging surface. The schema keeps the door open for pluggability later, but v0.1 ships single-backend.

The reference implementation runs kubo as a sidecar, talks to it over HTTP. Files added to IPFS at upload time, pinned by origin instance, replicated by user pinning action. Native `ipfs://` URIs in the protocol, HTTPS gateways for end users who don't run IPFS nodes.

### ActivityPub plus extensions, not from scratch

We could have invented a new federation protocol tailored to CAD models. We chose ActivityPub plus a custom vocabulary instead. Reason: ecosystem leverage. Mastodon-compatible bridges, existing libraries, existing implementation patterns, existing operators who already know how to run AP servers. We extend the vocabulary with Model, Remix, Built, Pin — but the wire format stays AP.

A wholly new protocol would have been more elegant and more wrong. The pragmatism is the point.

### The Built activity is the name and the killer feature

Thingiverse's "Makes" are the deepest community signal — photos uploaded by people who actually fabricated something. Implies effort, success, real verification. We made Built a first-class activity in the protocol. Crucially, it's format-agnostic — CNC, lasercut, milled, sewn, printed, woodworked all qualify. "I built this" works for everything.

Federating Built across instances is a real differentiator over centralized maker sites. Build something on instance A from a model on instance B, and the build count updates everywhere. The maker on B sees their work being made; the builder on A gets credit in their portfolio.

This is also why the project itself is called Built. Past-tense verb, action-oriented, format-agnostic, gives natural language to user-facing copy. "23 people have built this." "Build a remix." Works.

### Python backend, Next.js frontend

Python because FreeCAD itself is Python-scriptable. When server-side FCStd manipulation matters — thumbnail rendering, metadata extraction, parameter substitution — FreeCAD's Python API is right there. Without that bonus, the choice would have been closer.

Next.js because discovery depends on Google indexing depends on server-rendered HTML. React Server Components handle this naturally. No SPA-only architecture; every page is crawlable, shareable, and works without JavaScript for basic content viewing.

This is not the founder's usual stack (AdonisJS). The stack was chosen for the project's needs, not the founder's habits. That's a deliberate signal.

### Mandatory hash, optional everything else

The protocol requires a `contentHash` on every model file. It does not require any particular URL scheme. It allows multiple `mirrors`. This is the minimum viable content addressing — content is verifiable regardless of where it lives. IPFS is recommended; HTTPS-only is acceptable; GitHub-backed is acceptable. The protocol doesn't care; the hash makes it all work.

This is the design pattern that lets v0.1 be IPFS-mandatory while v0.2 can add pluggable storage without breaking changes.

---

## What we explicitly rejected and why

**The "social vault" framing.** Ondsel Lens framed itself as engineering PDM — workspaces, projects, teams, vaults. That's the wrong vocabulary for a maker community. Built is about sharing, finding, remixing. "Vault" is for ISO 9001 audits. We use words like "publish," "remix," "build" instead.

**Centralized search.** Tempting to run one big search node that indexes everything. Rejected because it reintroduces a single point of failure for discovery. Better: every instance indexes what it sees (locally + via relay subscriptions). Specialized search instances can exist, but they're not privileged — anyone can run one.

**Token economics.** Filecoin and the IPFS-adjacent crypto ecosystem are tempting because they promise to incentivize replication. Rejected for two reasons: they're incompatible with the no-capture principle, and they would alienate the maker community immediately. Pure IPFS, no token layer.

**STEP-first or format-agnostic storage.** STEP files are dead-on-arrival for remix — they have no sketches, no constraints, no history. Allowing STEP-only uploads would mean the catalog fills with un-remixable objects, which defeats the point. FCStd-first is a deliberate quality bar. Other formats with parametric semantics (OpenSCAD, CadQuery, KiCad) get equal treatment as the project expands.

**Premium tier gating community features.** Some federated projects have flirted with paywalls for advanced features. Rejected absolutely. Community features stay free for all users on all instances. Paid services exist only for instance operators (managed hosting, etc.), and they fund development without compromising user-facing access.

**Building a Lens-compatible compatibility layer.** Initially considered shipping our protocol as a superset of Ondsel Lens's API. Rejected after reading the actual Ondsel server code — Lens is heavily Feathers.js-conventional with PDM semantics baked deep. Building Lens-compat means absorbing those conventions. Cleaner to build a new protocol with clean semantics and a thoughtful Mastodon bridge.

**Project-as-Actor.** Already discussed. Killed for breaking Mastodon compatibility.

**Federation as v2 feature.** Already discussed. Killed for being architecturally impossible to retrofit.

---

## The bet

Here is what we are wagering on.

**The bet on federation:** that the maker community in 2026 is ready for a federated tool the way social media users were ready for Mastodon in 2022. Different forcing function — not Twitter implosion but accumulated frustration with Thingiverse's decline and the general post-platform exhaustion. The audience exists; they just need a thing that works.

**The bet on UX:** that an honestly better experience can overcome the network effects of incumbent platforms. Built doesn't need to be ten times better — it needs to be visibly better on the things makers actually do. Search that works. Remix that's clean. Builds that federate. Licenses that are clear. The 3D viewer that loads fast.

**The bet on content addressing:** that "your work survives any instance dying" is a strong enough story to overcome new-platform skepticism. Makers have seen Thingiverse decline. They've seen Wikifactory pivot. They've seen Ondsel die. The third time you hear "I lost my designs because the platform shut down," you're ready for an architecture that doesn't have that failure mode.

**The bet on Python:** that the FreeCAD-scripting bonus matters more than ecosystem familiarity (Node has better AP libraries today). When we eventually need server-side FCStd manipulation, Python wins decisively.

**The bet on shipping:** that getting v0.1 in front of real users beats writing the perfect spec. The spec exists to make v0.1 coherent; it doesn't need to be complete before code starts. Communicate when there's something to communicate about. Outreach to Pieter, NLnet, the FreeCAD community happens after there's a working demo to point at, not before.

---

## The path

The founder's preferred way of working: do the thing, put it in people's hands, communicate, try to be compatible and nice, let the tech speak for itself. This document and the spec exist to make v0.1 coherent. They don't need to be perfect. They need to be good enough to ship from.

The plan:

1. Build v0.1 — a single instance, federation-ready, with the core experience
2. Self-host it on existing infrastructure (alien.club homelab is enough for thousands of users at this stage)
3. Migrate the founder's 50 personal FreeCAD projects onto it as the seed catalog
4. Open it for signup quietly — friends, the FreeCAD forum showcase thread, a Reddit post or two
5. Listen. Iterate. Fix the rough edges. Add what's missing.
6. When v0.1 is solid: write the protocol doc up cleanly, push it to a public repo, announce it more broadly
7. Reach out to Pieter Hijma and the FreeCAD Project Association with a working demo, not just a pitch
8. Apply for NLnet (or the next round, if Feb 1 is too soon)

The technology speaks. The communications follow.

---

## What success looks like

In one year: hundreds of designers actively publishing on Built. The 3D viewer is the best in any maker platform. Search returns relevant FCStd models. Remixes form visible lineage graphs. The Built activity is being used. At least one second instance is running, operated by someone else. Mastodon users follow Built makers and engage with their posts naturally.

In three years: thousands of designers. Multiple instances operated by different communities (a FreeCAD-specific instance, a CNC-focused instance, a fashion-pattern instance, a hackerspace instance). The protocol has v0.3 or v0.4 with bridges to Bluesky and additional object types. NLnet has funded multiple grants for ecosystem development. The FreeCAD Project Association endorses Built as the community's recommended sharing infrastructure.

In ten years: Built is what GitHub became for software — the place where the parametric design commons lives. Multiple frontends exist on top of the protocol. Companies use it for open-source hardware projects. Schools use it for teaching CAD. The protocol is mature, the ecosystem is diverse, and the commons has compounded into something genuinely valuable that nobody owns.

The wager is that this is achievable, that the moment is right, and that nobody else is going to build it because everyone else who has tried got the framing wrong — they built a startup, not a commons; a product, not a protocol; a single solution, not a layered architecture.

We build both layers. We ship the product so the protocol has somewhere to land. We open the protocol so the product doesn't have to last forever to make the commons immortal.

That's the project. That's the bet. That's why this is worth doing.
