# Design decisions

Where the specification left room, the choice went to whatever is clearest for a student seeing the topic for the first time.

## Boolean algebra

- **Minimal means fewest terms, then fewest literals.** This is the order used when grouping a K-map by hand.
- **XOR sits between AND and OR.** `AB ^ C + D` reads as `((AB) ^ C) + D`.
- **AB runs across the top of a K-map.** Textbooks differ, so there is a **Swap axes** button.
- **The output is called F** unless F is an input. Then it is Z, Y or another free letter.

## Hazards and simulation

- **Glitches depend on direction.** With equal delays, F = AB' + BC glitches when B falls, not when it rises. Selecting a hazard therefore plays the glitching direction first, then returns.
- **A pulse exactly as wide as a gate's delay passes in the inertial model.** With all delays at 1, transport and inertial look the same. One example uses a slower OR gate to show the difference.
- **Don't-cares are judged by what the circuit outputs.** Once a group covers an X, that cell is a 1 and can take part in a hazard.
- **Hazard rules apply to two-level circuits.** Typed and drawn circuits are instead simulated for every single-input change, up to 8 inputs. This also finds dynamic hazards, but only those that the current delays expose.
- **Delay settings belong to a gate's function, not its position.** A delay set on the AB' gate survives **Fix it**.

## Flip-flops and counters

- **Forbidden inputs give X.** This covers S = R = 1, and preset and clear asserted together. Real hardware would settle somewhere, but you cannot rely on where.
- **Preset and clear are active low**, as on common 74-series parts.
- **Inputs change half a cycle before the active edge**, so a functional simulation never violates setup or hold. The clock timing page studies those.
- **Ripple counters with a short modulus count up only.** They clear themselves through a NAND gate, which is the standard textbook circuit and shows its own brief wrong state.

## State machines

- **The state table is the stored form and the diagram is a view.** One entry per state and input means nothing can be defined twice.
- **One-hot machines skip K-maps.** Their equations can need up to 18 variables, so they are read from the arcs, as is done by hand.
- **A don't-care matches only another don't-care during state minimization.** Treating it as a wildcard makes equivalence non-transitive, and the implication table method no longer gives one answer.
- **Unreachable states are dropped before minimizing.** They raise a warning, not an error.
- **Two methods find the equivalent states.** The implication table is what students learn, and partition refinement checks it on screen.

## Clock timing

- **Skew = capture clock arrival − launch clock arrival.** Positive skew means the capture clock is late: it helps setup and hurts hold. The page states this next to the diagram, because some books use the opposite sign.
- **One delay unit counts as 1 ns** when a synthesized circuit is loaded into the clock timing page.

## Interface

- **Color is never the only signal.** K-map groups also differ in line style, wires carrying 1 are thicker, and glitches have a symbol and a label.
- **Projector mode keeps controls that a demonstration needs**, such as the hazard list and the timing sliders. It hides the other side panels.
- **Links carry the whole document.** This makes them long, but needs no server and no accounts.

## Testing

- **Playwright's WebKit stands in for Safari.** It shares Safari's engine but is not the same program, so check once on a real Mac or iPad before relying on it in class.
