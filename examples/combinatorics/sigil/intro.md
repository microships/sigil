# One choice, many possibilities

Move **n** to change the number of available elements and **k** to change how many you choose. The SVG below contains real sliders, a generated graph, and its own JavaScript. It uses no external services or libraries.

**Open the generated HTML in a full browser.** A chat or file preview may disable JavaScript. The component says **Interactivity active** once it has initialized.

![Interactive permutations and combinations with sliders, a prefix tree and a state DAG](assets/permutation-tree.svg)

## Try these cases

1. Start with **n = 3, k = 2, Permutations, Prefix tree**: the six leaves are AB, AC, BA, BC, CA and CB.
2. Switch **Graph** to **State DAG**: those six paths end at only three set states. AB and BA both reach {A,B}.
3. Switch **Counting** to **Combinations**: order stops mattering, so the result becomes three.
4. Choose **n = 4, k = 3**: there are 24 permutations or four combinations.
5. Set **k = 0**: there is exactly one empty choice.

The prefix tree is itself a DAG. The **State DAG** view goes further and merges states with the same chosen elements, retaining the multiplicity of paths.

## The counting rules

Without replacement, when order matters:

$$
P(n,k) = \frac{n!}{(n-k)!}.
$$

When order does not matter:

$$
\binom{n}{k} = \frac{n!}{k!(n-k)!}.
$$

The SVG regenerates its nodes and edges on every slider input. For PDF, the initial values are **n = 3**, **k = 2**, permutations, and prefix tree.
