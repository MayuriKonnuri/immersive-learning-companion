/**
 * QUIZ_BANK
 * ----------
 * Quiz questions keyed by moduleId — the SAME id used in
 * src/data/arLabData.ts, src/data/searchIndex.js, and
 * src/data/moduleMilestones.js. This is the one place quiz content
 * lives; Quizzes.jsx never hardcodes a subject/module list itself, it
 * just looks up `QUIZ_BANK[concept.id]` for every concept AR_LAB_SUBJECTS
 * currently has.
 *
 * A moduleId with no entry here simply has no quiz yet — it won't
 * appear on the Quizzes page — rather than the page breaking or
 * showing a placeholder. Adding a future module's quiz is just adding
 * one entry here with that module's exact id; nothing in Quizzes.jsx
 * needs to change.
 */
export const QUIZ_BANK = {
  // ---------------------------------------------------------------
  // Computer Networks
  // ---------------------------------------------------------------
  bus_topology: {
    questions: [
      {
        prompt: 'In a bus topology, how are devices connected?',
        options: [
          'Each device connects to one central hub',
          'All devices share a single backbone cable',
          'Each device connects to exactly two neighbors',
          'Every device connects to every other device',
        ],
        correctIndex: 1,
      },
      {
        prompt: 'What typically happens to the rest of the network if the main backbone cable breaks?',
        options: [
          'Nothing — traffic reroutes automatically',
          'Only the two nearest devices lose connection',
          'The entire segment can go down',
          'The network doubles its speed',
        ],
        correctIndex: 2,
      },
      {
        prompt: 'Compared to other topologies, cabling cost in a bus topology is usually:',
        options: ['Highest', 'Lowest', 'Impossible to estimate', 'Irrelevant'],
        correctIndex: 1,
      },
      {
        prompt: 'When one device sends data on a bus network, who receives the signal?',
        options: [
          'Only the destination device',
          'Only the central hub',
          'Every device on the shared cable',
          'No one — it is stored for later',
        ],
        correctIndex: 2,
      },
    ],
  },
  coaxial_cable: {
    questions: [
      {
        prompt: 'A coaxial cable is built from concentric layers around a central:',
        options: ['Copper conductor', 'Glass fiber', 'Plastic sheath only', 'Air gap'],
        correctIndex: 0,
      },
      {
        prompt: 'What is the main job of the braided/foil shielding layer in a coaxial cable?',
        options: [
          'Carry the actual signal',
          'Reduce electromagnetic interference',
          'Make the cable lighter',
          'Increase the cable diameter',
        ],
        correctIndex: 1,
      },
      {
        prompt: 'Which layer sits directly outside the insulating dielectric in a coaxial cable?',
        options: ['Outer plastic jacket', 'Shielding layer', 'Core conductor', 'Signal connector'],
        correctIndex: 1,
      },
      {
        prompt: 'The outermost layer of a coaxial cable mainly provides:',
        options: [
          'Electrical conductivity',
          'Signal amplification',
          'Physical protection and insulation',
          'Bandwidth increase',
        ],
        correctIndex: 2,
      },
    ],
  },
  star_topology: {
    questions: [
      {
        prompt: 'In a star topology, every device connects directly to:',
        options: ['A shared backbone cable', 'One central hub or switch', 'Its two nearest neighbors', 'Every other device'],
        correctIndex: 1,
      },
      {
        prompt: 'If one non-central device fails in a star topology, what usually happens to the rest of the network?',
        options: [
          'The entire network goes down',
          'Only that one device loses connectivity',
          'All devices lose connectivity except the hub',
          'The hub also fails',
        ],
        correctIndex: 1,
      },
      {
        prompt: 'What is the single biggest point of failure in a star topology?',
        options: ['Any one endpoint device', 'The central hub', 'The longest cable', 'The power outlet'],
        correctIndex: 1,
      },
      {
        prompt: 'When device A sends data to device B in a star topology, the data travels:',
        options: [
          'Directly from A to B with no intermediary',
          'From A to the hub, then from the hub to B',
          'Around the whole network until it reaches B',
          'Through every other device first',
        ],
        correctIndex: 1,
      },
    ],
  },
  ring_topology: {
    questions: [
      {
        prompt: 'In a ring topology, each device connects to exactly how many neighbors?',
        options: ['One', 'Two', 'Three', 'All other devices'],
        correctIndex: 1,
      },
      {
        prompt: 'In a basic single ring, data generally travels:',
        options: [
          'Directly to any device instantly',
          'Hop by hop around the loop until it reaches the destination',
          'Through a central hub',
          'Over a shared bus cable',
        ],
        correctIndex: 1,
      },
      {
        prompt: 'What happens to a simple, single ring topology if one link between two neighboring devices breaks?',
        options: [
          'Nothing changes at all',
          'Only the two connected devices are affected',
          'The loop can be broken, disrupting communication around the ring',
          'The network automatically becomes a star',
        ],
        correctIndex: 2,
      },
      {
        prompt: 'A key characteristic that distinguishes a ring topology from a bus topology is:',
        options: [
          'Ring devices share one open-ended cable',
          'Ring devices form a closed loop with two neighbors each',
          'Ring topologies have no cables at all',
          'Ring topologies require a central hub',
        ],
        correctIndex: 1,
      },
    ],
  },
  mesh_topology: {
    questions: [
      {
        prompt: 'A defining feature of a (full) mesh topology is that devices are connected:',
        options: [
          'Only to one central hub',
          'In a single closed loop',
          'Directly to multiple other devices for redundancy',
          'Along a single shared backbone',
        ],
        correctIndex: 2,
      },
      {
        prompt: 'If one link fails in a mesh topology with multiple redundant paths, data can usually:',
        options: [
          'No longer reach its destination at all',
          'Be rerouted through an alternate path',
          'Only travel one direction from then on',
          'Only be sent through the failed link once repaired',
        ],
        correctIndex: 1,
      },
      {
        prompt: 'Compared to a star or bus topology, a mesh topology generally requires:',
        options: [
          'Far less cabling',
          'No cabling at all',
          'More connections and cabling due to redundant links',
          'Exactly the same amount of cabling',
        ],
        correctIndex: 2,
      },
      {
        prompt: 'The main advantage a mesh topology offers over most other topologies is:',
        options: ['Lower cost', 'Simplicity', 'Fault tolerance through redundant paths', 'Requiring the fewest cables'],
        correctIndex: 2,
      },
    ],
  },
  hybrid_topology: {
    questions: [
      {
        prompt: 'A hybrid topology is best described as:',
        options: [
          'A topology with no cables at all',
          'A combination of two or more different topologies bridged together',
          'A topology limited to exactly two devices',
          'Another name for a pure bus topology',
        ],
        correctIndex: 1,
      },
      {
        prompt: 'One key benefit of combining clusters (e.g. a star cluster and a ring/bus cluster) over a bridge is that:',
        options: [
          'A failure in one cluster can stay isolated from the other',
          'All clusters must fail together',
          'It eliminates the need for any hub',
          'It removes the need for cabling entirely',
        ],
        correctIndex: 0,
      },
      {
        prompt: 'In a hybrid network, the link connecting two different topology clusters together is typically called the:',
        options: ['Backbone bridge', 'Terminal node', 'Root switch', 'Shielding layer'],
        correctIndex: 0,
      },
      {
        prompt: 'Why might an organization choose a hybrid topology over a single pure topology?',
        options: [
          'To combine strengths of different topologies for their specific needs',
          'Because it is always the cheapest option',
          'Because it uses no cabling',
          'Because it never has a single point of failure anywhere',
        ],
        correctIndex: 0,
      },
    ],
  },

  // ---------------------------------------------------------------
  // DSA
  // ---------------------------------------------------------------
  stack: {
    questions: [
      {
        prompt: 'A stack follows which ordering principle?',
        options: ['FIFO — First In, First Out', 'LIFO — Last In, First Out', 'Random access', 'Priority based'],
        correctIndex: 1,
      },
      {
        prompt: 'What does the "push" operation do on a stack?',
        options: [
          'Removes the top element',
          'Adds a new element to the top',
          'Looks at the bottom element without removing it',
          'Reverses the whole stack',
        ],
        correctIndex: 1,
      },
      {
        prompt: 'What does "peek" do on a stack?',
        options: [
          'Removes and returns the top element',
          'Adds an element to the top',
          'Returns the top element without removing it',
          'Empties the entire stack',
        ],
        correctIndex: 2,
      },
      {
        prompt: 'If you push 1, 2, then 3 onto an empty stack, what does the next "pop" return?',
        options: ['1', '2', '3', 'The stack is empty'],
        correctIndex: 2,
      },
    ],
  },
  queue: {
    questions: [
      {
        prompt: 'A simple queue follows which ordering principle?',
        options: ['LIFO — Last In, First Out', 'FIFO — First In, First Out', 'Random order', 'Priority order'],
        correctIndex: 1,
      },
      {
        prompt: 'Where does "enqueue" add a new element in a simple queue?',
        options: ['At the front', 'At the rear', 'In the middle', 'Wherever there is space'],
        correctIndex: 1,
      },
      {
        prompt: 'Where does "dequeue" remove an element from in a simple queue?',
        options: ['The rear', 'The middle', 'The front', 'A random position'],
        correctIndex: 2,
      },
      {
        prompt: 'If you enqueue A, then B, then C, what does the first "dequeue" return?',
        options: ['A', 'B', 'C', 'Nothing, the queue is empty'],
        correctIndex: 0,
      },
    ],
  },
  circular_queue: {
    questions: [
      {
        prompt: 'What problem does a circular queue solve compared to a simple linear queue?',
        options: [
          'It allows duplicate elements',
          'It reuses freed slots instead of wasting space after dequeues',
          'It sorts elements automatically',
          'It removes the need for a REAR pointer',
        ],
        correctIndex: 1,
      },
      {
        prompt: 'In a circular queue, once REAR reaches the last slot and space frees up at the front, REAR:',
        options: [
          'Stays stuck at the last slot forever',
          'Wraps back around to the first slot',
          'Resets the whole queue to empty',
          'Becomes equal to FRONT immediately',
        ],
        correctIndex: 1,
      },
      {
        prompt: 'A circular queue is still fundamentally:',
        options: ['LIFO', 'FIFO with wraparound reuse of space', 'Priority based', 'Unordered'],
        correctIndex: 1,
      },
      {
        prompt: 'What typically indicates a circular queue is full?',
        options: [
          'FRONT and REAR pointing to the same free slot pattern that signals no space left',
          'The queue automatically expanding',
          'REAR always being 0',
          'FRONT always being -1',
        ],
        correctIndex: 0,
      },
    ],
  },
  priority_queue: {
    questions: [
      {
        prompt: 'In a priority queue, elements are removed based on:',
        options: ['Insertion order only', 'Their assigned priority', 'Random selection', 'Alphabetical order'],
        correctIndex: 1,
      },
      {
        prompt: 'If two elements in a priority queue have the same priority, they are typically served in:',
        options: ['Reverse insertion order', 'FIFO order relative to each other', 'Random order', 'LIFO order'],
        correctIndex: 1,
      },
      {
        prompt: 'In a typical priority queue setup where 1 = highest priority, which element is removed first?',
        options: [
          'The element with the highest priority number',
          'The element with the lowest priority number',
          'Whichever element was inserted last',
          'A randomly chosen element',
        ],
        correctIndex: 1,
      },
      {
        prompt: 'What does "insert with priority" add to a priority queue?',
        options: [
          'An element only, priority is assigned later',
          'A value paired with a priority level',
          'A value that replaces the highest-priority element',
          'Nothing — it just reorders existing elements',
        ],
        correctIndex: 1,
      },
    ],
  },
  deque: {
    questions: [
      {
        prompt: 'A deque (double-ended queue) allows insertion and deletion at:',
        options: ['Only the front', 'Only the rear', 'Both the front and the rear', 'Only the middle'],
        correctIndex: 2,
      },
      {
        prompt: 'Compared to a simple queue, what makes a deque different?',
        options: [
          'It only supports LIFO operations',
          'Both ends are active for insert/delete, not just one',
          'It cannot wrap around a fixed set of slots',
          'It has no FRONT or REAR indicator',
        ],
        correctIndex: 1,
      },
      {
        prompt: 'In a deque, the FRONT and REAR indicators can move:',
        options: [
          'Only in the same direction together',
          'Independently, and each can move in either direction',
          'Never — they are fixed',
          'Only clockwise',
        ],
        correctIndex: 1,
      },
      {
        prompt: 'A deque built over a fixed ring of reusable slots behaves most like a:',
        options: [
          'Stack with no reuse of space',
          'Circular structure supporting insert/delete from both ends',
          'Sorted array',
          'Single linked list',
        ],
        correctIndex: 1,
      },
    ],
  },
  linked_list: {
    questions: [
      {
        prompt: 'Unlike an array, a singly linked list stores its elements:',
        options: [
          'In contiguous memory with fixed size',
          'As nodes connected by NEXT references, wherever memory is available',
          'Only in reverse order',
          'In a fixed-size circular ring only',
        ],
        correctIndex: 1,
      },
      {
        prompt: 'Each node in a singly linked list typically stores:',
        options: [
          'Only a DATA value',
          'A DATA value and a NEXT reference to the following node',
          'Two NEXT references, one forward and one backward',
          'A priority level',
        ],
        correctIndex: 1,
      },
      {
        prompt: 'Traversing a singly linked list means:',
        options: [
          'Jumping directly to any node by index',
          'Following NEXT references from HEAD until reaching NULL',
          'Sorting the nodes by value',
          'Deleting every node one by one',
        ],
        correctIndex: 1,
      },
      {
        prompt: 'What does the last node\'s NEXT reference typically point to in a singly linked list?',
        options: ['The HEAD node', 'Itself', 'NULL', 'The second-to-last node'],
        correctIndex: 2,
      },
    ],
  },
}

export default QUIZ_BANK
