/**
 * MODULE_MILESTONES
 * ------------------
 * What "meaningful interaction" means for each module, expressed as a
 * flat list of milestone keys. A module's progress percentage (see
 * progressStore.js) is just: milestones the student actually reached /
 * milestones listed here. Every key here is reported by that module's
 * own viewer via useModuleProgress (see src/hooks/useModuleProgress.js)
 * at the exact point a real, meaningful action happens — never on a
 * timer, and never for an action that failed (e.g. pushing onto a full
 * stack does not count as "pushed").
 *
 * Adding a future module: add one entry here with its moduleId (must
 * match the concept id in arLabData.ts) and call `report('key')` from
 * inside its viewer at the right moments — nothing else needs to
 * change; Home, Explore Subjects, and Continue Learning all derive
 * from this automatically.
 *
 * A moduleId with no entry here still works — useModuleProgress falls
 * back to DEFAULT_MILESTONES so simply opening it is enough to show
 * some progress, rather than the module silently never appearing.
 */
export const DEFAULT_MILESTONES = ['opened']

export const MODULE_MILESTONES = {
  // Computer Networks
  bus_topology: ['opened', 'selected_node', 'sent_data'],
  coaxial_cable: ['opened', 'selected_layer', 'viewed_all_layers'],
  star_topology: ['opened', 'selected_node', 'sent_data'],
  ring_topology: ['opened', 'selected_node', 'sent_data', 'interacted_link'],
  mesh_topology: ['opened', 'selected_node', 'sent_data', 'interacted_link'],
  hybrid_topology: ['opened', 'selected_node', 'sent_data', 'interacted_link'],

  // DSA
  stack: ['opened', 'viewed_info', 'pushed', 'popped', 'peeked'],
  queue: ['opened', 'viewed_info', 'enqueued', 'dequeued', 'peeked'],
  circular_queue: ['opened', 'viewed_info', 'enqueued', 'dequeued', 'peeked', 'checked_state'],
  priority_queue: ['opened', 'viewed_info', 'inserted', 'removed', 'peeked', 'checked_state'],
  deque: ['opened', 'viewed_info', 'inserted', 'deleted', 'peeked', 'checked_state'],
  linked_list: ['opened', 'viewed_info', 'inserted', 'deleted', 'peeked', 'traversed'],
  fibonacci_recursion: ['opened', 'viewed_info', 'built_tree', 'selected_node', 'played_animation'],
  factorial_recursion: ['opened', 'viewed_info', 'built_tree', 'selected_node', 'played_animation'],
  generic_recursion: ['opened', 'entered_code', 'entered_test_case', 'generated_view', 'played_animation'],
  dp_tabulation: [
    'opened',
    'entered_code',
    'entered_test_case',
    'generated_view',
    'initialized_table',
    'computed_cells',
    'completed_table',
    'viewed_result',
  ],
}

export const getMilestonesForModule = (moduleId) =>
  MODULE_MILESTONES[moduleId] || DEFAULT_MILESTONES
