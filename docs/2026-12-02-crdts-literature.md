❯ is there a crdt paper that starts arguing for lattices and introduces the general background?

⏺ These are the ones I'd read, from memory (I didn't look them up now, so check titles and years if you cite them):

  1. Shapiro, Preguiça, Baquero, Zawirski: "A comprehensive study of Convergent and Commutative Replicated Data Types" (INRIA research report RR-7506, 2011). This is the founding paper. It defines state-based CRDTs as join-semilattices, proves that replicas joining
     each other's states converge, and catalogues counters, registers and sets (G-Set, 2P-Set, OR-Set, LWW). The short version is "Conflict-free Replicated Data Types" (SSS 2011), but the report has the background and the proofs. Start here.
  2. Conway, Marczak, Alvaro, Hellerstein, Maier: "Logic and Lattices for Distributed Programming" (SoCC 2012, the Bloom^L paper). This one argues most directly for lattices as a programming model. It builds programs from small lattices plus monotone functions
     between them, which is close to how Lattice.ts composes max, struct and record. It also explains why computing things on read from a monotone state is safe (relevant to your done problem).
  3. Almeida, Shoker, Baquero: "Delta State Replicated Data Types" (JPDC 2018). This covers the composition rules (product, lexicographic product, maps) and sending deltas instead of whole states. Those are your epoch question and Problem 3 in the session doc.
  4. Preguiça, Baquero, Shapiro: "Conflict-free Replicated Data Types" (Encyclopedia of Big Data Technologies, 2018; arXiv 1805.06358). A short survey to read first if you want the overview before the details.

  For the intuition behind "why lattices" without the formalism, Hellerstein and Alvaro's "Keeping CALM" (CACM 2020) explains which programs can run without coordination, and why monotonic ones can.
