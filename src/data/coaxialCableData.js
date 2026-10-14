/**
 * Coaxial Cable data model — plain JS, framework-agnostic (no React or
 * Three.js imports), mirroring the same separation-of-concerns pattern
 * as ../busTopologyData.js: pure data + pure lookup functions, kept
 * apart from the component that renders and animates them.
 *
 * The five layers are listed outside-in, which is also the order the
 * "Explore Layer by Layer" pills are shown in and the order a student
 * would naturally cut into a real cable.
 */

export const COAX_LAYERS = [
  {
    id: 'jacket',
    title: 'Plastic Cover',
    eyebrow: 'Layer 1 · Outermost',
    body: 'Protects the cable from physical damage and environmental exposure.',
  },
  {
    id: 'insulator',
    title: 'Insulator',
    eyebrow: 'Layer 2',
    body: 'Separates the inner conductor from the outer conductor and prevents electrical contact.',
  },
  {
    id: 'outer_conductor',
    title: 'Outer Conductor',
    eyebrow: 'Layer 3',
    body: 'Provides shielding and acts as the return path for the electrical signal.',
  },
  {
    id: 'inner_insulator',
    title: 'Inner Insulator',
    eyebrow: 'Layer 4',
    body: 'Maintains separation between the inner conductor and the outer conductor.',
  },
  {
    id: 'inner_conductor',
    title: 'Inner Conductor',
    eyebrow: 'Layer 5 · Core',
    body: 'Carries the electrical signal through the cable.',
  },
]

/**
 * getCoaxExplorerCopy
 * ---------------------
 * `selection` is a layer id (see COAX_LAYERS above) or null. Returns the
 * { eyebrow, title, body } shown in the right-side panel — same shape
 * as busTopologyData.js's getTopologyExplorerCopy.
 */
export function getCoaxExplorerCopy(selection) {
  if (!selection) {
    return {
      eyebrow: 'Get started',
      title: 'Explore the Coaxial Cable',
      body: 'Select a layer below to open it and see what lies underneath — or press Show All Layers to reassemble the cable.',
    }
  }
  const layer = COAX_LAYERS.find((l) => l.id === selection)
  if (layer) return layer
  return getCoaxExplorerCopy(null)
}

export const COAX_CABLE_SUMMARY =
  'A coaxial cable is built from five concentric layers, each nested inside the next, working together to carry a signal while shielding it from interference.'
