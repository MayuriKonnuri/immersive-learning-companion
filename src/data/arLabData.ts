export interface Concept {
  id: string
  title: string
  /** 2-3 line description shown on the module card itself. */
  description: string
  subjectId: string
  /** 'bus_topology' opens BusTopologyViewer, 'coaxial_cable' opens
   *  CoaxialCableViewer, 'star_topology' opens StarTopologyViewer,
   *  'ring_topology' opens RingTopologyViewer, 'mesh_topology' opens
   *  MeshTopologyViewer, 'hybrid_topology' opens HybridTopologyViewer,
   *  'stack' opens StackViewer, 'queue' opens QueueViewer,
   *  'circular_queue' opens CircularQueueViewer, 'priority_queue' opens
   *  PriorityQueueViewer, 'deque' opens DequeViewer, 'linked_list' opens
   *  LinkedListViewer, 'fibonacci_recursion' opens
   *  FibonacciRecursionViewer, 'factorial_recursion' opens
   *  FactorialRecursionViewer.
   *  Anything else has no viewer yet and opens the generic in-progress
   *  placeholder instead. Future DSA concepts (Tree, Graph, etc.) will
   *  add their own viewerType values here once their 3D viewers are
   *  built. */
  viewerType:
    | 'bus_topology'
    | 'coaxial_cable'
    | 'star_topology'
    | 'ring_topology'
    | 'mesh_topology'
    | 'hybrid_topology'
    | 'stack'
    | 'queue'
    | 'circular_queue'
    | 'priority_queue'
    | 'deque'
    | 'linked_list'
    | 'fibonacci_recursion'
    | 'factorial_recursion'
    | 'generic_recursion'
    | 'dp_tabulation'
}

export interface Subject {
  id: string
  /** Shown in the tab. Nothing else about a subject is ever displayed. */
  title: string
  concepts: Concept[]
}

/**
 * AR_LAB_SUBJECTS
 * ----------------
 * Subjects are pure navigation — only `id` and `title` are ever rendered
 * for a subject. All descriptive content lives on individual concepts.
 */
export const AR_LAB_SUBJECTS: Subject[] = [
  {
    id: 'computer_networks',
    title: 'Computer Networks',
    concepts: [
      {
        id: 'bus_topology',
        title: 'Bus Topology',
        description:
          'See how every device shares one backbone cable. Select a computer and send data to watch the signal travel the bus and reach the other nodes.',
        subjectId: 'computer_networks',
        viewerType: 'bus_topology',
      },
      {
        id: 'coaxial_cable',
        title: 'Coaxial Cable',
        description:
          'Explore the internal layers of a coaxial cable through an interactive 3D cutaway.',
        subjectId: 'computer_networks',
        viewerType: 'coaxial_cable',
      },
      {
        id: 'star_topology',
        title: 'Star Topology',
        description:
          'See how every computer connects directly to one central hub. Select a computer and send data to watch it relay through the hub to another node.',
        subjectId: 'computer_networks',
        viewerType: 'star_topology',
      },
      {
        id: 'ring_topology',
        title: 'Ring Topology',
        description:
          'See how every computer connects only to its two neighbors in a closed loop. Select a source and destination to watch data hop around the ring — or break a link to see the loop fail.',
        subjectId: 'computer_networks',
        viewerType: 'ring_topology',
      },
      {
        id: 'mesh_topology',
        title: 'Mesh Topology',
        description:
          'See how computers connect directly to multiple others for maximum redundancy. Send data between two computers, then sever a link to watch the mesh automatically reroute around it.',
        subjectId: 'computer_networks',
        viewerType: 'mesh_topology',
      },
      {
        id: 'hybrid_topology',
        title: 'Hybrid Topology',
        description:
          'See how a Star cluster and a Ring (or Bus) cluster combine into one network over a single backbone bridge. Send data across the bridge, or break a link, to see how failures stay isolated to just one side.',
        subjectId: 'computer_networks',
        viewerType: 'hybrid_topology',
      },
    ],
  },
  {
    id: 'dsa',
    title: 'Data Structures & Algorithms',
    // Stack, Simple Queue, Circular Queue, Priority Queue, Deque, Singly
    // Linked List, Fibonacci Using Recursion, and Factorial Using
    // Recursion are implemented so far.
    // Binary Tree, BST, Heap, Graph, Searching, Sorting, etc. will be
    // added here later, each the same way these eight are defined below
    // (id, title, description, subjectId: 'dsa', viewerType) —
    // SEARCH_INDEX (searchIndex.js) is derived from this array, so new
    // DSA concepts become searchable automatically once added, with no
    // changes needed elsewhere.
    concepts: [
      {
        id: 'stack',
        title: 'Stack',
        description:
          'See LIFO — Last In, First Out — in action. Push values onto the top, pop the top one off, or peek at it without removing it.',
        subjectId: 'dsa',
        viewerType: 'stack',
      },
      {
        id: 'queue',
        title: 'Simple Queue',
        description:
          'See FIFO — First In, First Out — in action. Enqueue values at the rear, dequeue from the front, or peek at the front element without removing it.',
        subjectId: 'dsa',
        viewerType: 'queue',
      },
      {
        id: 'circular_queue',
        title: 'Circular Queue',
        description:
          'See FIFO with circular reuse of space. Enqueue and dequeue around a fixed ring of slots, and watch REAR wrap back to the first slot once freed space opens up.',
        subjectId: 'dsa',
        viewerType: 'circular_queue',
      },
      {
        id: 'priority_queue',
        title: 'Priority Queue',
        description:
          'See elements served by priority instead of arrival order. Insert a value with a priority (1 = highest), remove the highest-priority element, and watch equal priorities fall back to FIFO order.',
        subjectId: 'dsa',
        viewerType: 'priority_queue',
      },
      {
        id: 'deque',
        title: 'Double-Ended Queue (Deque)',
        description:
          'See both ends active at once. Insert or delete at the FRONT or the REAR — watch both indicators move independently around a fixed ring of reusable slots, in either direction.',
        subjectId: 'dsa',
        viewerType: 'deque',
      },
      {
        id: 'linked_list',
        title: 'Singly Linked List',
        description:
          'See a real linked structure, not an array. Insert or delete at the Beginning, End, or any Position, click a node to inspect its DATA and NEXT, and traverse from HEAD through NEXT references all the way to NULL.',
        subjectId: 'dsa',
        viewerType: 'linked_list',
      },
      {
        id: 'fibonacci_recursion',
        title: 'Fibonacci Series Using Recursion',
        description:
          'See F(n) = F(n-1) + F(n-2) become an actual call tree. Build it for any n, then Play through the recursion going down to the base cases and unwinding back up to the final result.',
        subjectId: 'dsa',
        viewerType: 'fibonacci_recursion',
      },
      {
        id: 'factorial_recursion',
        title: 'Factorial Using Recursion',
        description:
          'See F(n) = n \u00d7 F(n-1) become a real recursive call chain. Build it for any n, then Play through the recursion going down to the base case and unwinding back up to the final result.',
        subjectId: 'dsa',
        viewerType: 'factorial_recursion',
      },
      {
        id: 'generic_recursion',
        title: 'Generic Recursion Visualizer',
        description:
          'Paste your own recursive code in C, C++, Python or Java, enter a test case, and watch the real call and return sequence become a 3D chain or tree you can play step by step.',
        subjectId: 'dsa',
        viewerType: 'generic_recursion',
      },
      {
        id: 'dp_tabulation',
        title: 'Dynamic Programming - Tabulation',
        description:
          'Paste your own bottom-up DP code in C, C++, Java or Python, enter a test case, and watch the DP table get built cell by cell in 3D, with the exact cells and formula behind every value.',
        subjectId: 'dsa',
        viewerType: 'dp_tabulation',
      },
    ],
  },
]
