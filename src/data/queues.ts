import type { BenchmarkQueue } from '../types/cutloop';

const SYNTHETIC_NOTICE =
  'Synthetic benchmark scenario authored for CutLoop to evaluate multi-job circular offcut reuse under realistic workshop part mixes. All savings are computed deterministically from exact 2D geometry and publicly cited emission factors.';

export const BENCHMARK_QUEUES: BenchmarkQueue[] = [
  {
    id: 'school_robotics_fablab',
    name: 'School Robotics & FabLab Season',
    subtitle: '12 sequential jobs · Birch Plywood 18mm, Cast Acrylic 5mm, Aluminum 2mm',
    description:
      'Models one high-school robotics build season and FabLab semester: field elements, pit carts, CNC aluminum brackets, and laser-cut acrylic guards where offcuts from large structural jobs feed smaller sub-assemblies.',
    syntheticNotice: SYNTHETIC_NOTICE,
    jobs: [
      {
        id: 'rob-01',
        name: 'Field Perimeter & Bumper Backing',
        materialId: 'plywood_18mm',
        parts: [
          { id: 'r1-1', label: 'Long Bumper Rail', widthMm: 1180, heightMm: 420, qty: 4, grainLocked: true, trimmable: false },
          { id: 'r1-2', label: 'Corner Gusset Panel', widthMm: 620, heightMm: 460, qty: 4, grainLocked: false, trimmable: true },
          { id: 'r1-3', label: 'Drive Station Deck', widthMm: 950, heightMm: 520, qty: 1, grainLocked: true, trimmable: true },
        ],
      },
      {
        id: 'rob-02',
        name: 'Electronics Bellypan & Chassis Plates',
        materialId: 'aluminum_2mm',
        parts: [
          { id: 'r2-1', label: 'Main Bellypan', widthMm: 860, heightMm: 740, qty: 2, grainLocked: false, trimmable: false },
          { id: 'r2-2', label: 'Intake Side Plate', widthMm: 680, heightMm: 360, qty: 4, grainLocked: false, trimmable: true },
          { id: 'r2-3', label: 'Gearbox Backing', widthMm: 440, heightMm: 290, qty: 4, grainLocked: false, trimmable: false },
        ],
      },
      {
        id: 'rob-03',
        name: 'Laser-Cut Sensor & Battery Guards',
        materialId: 'acrylic_5mm',
        parts: [
          { id: 'r3-1', label: 'Main Safety Shield', widthMm: 920, heightMm: 560, qty: 3, grainLocked: false, trimmable: true },
          { id: 'r3-2', label: 'Electronics Cover', widthMm: 640, heightMm: 420, qty: 3, grainLocked: false, trimmable: true },
          { id: 'r3-3', label: 'Status Light Bezel', widthMm: 380, heightMm: 240, qty: 4, grainLocked: false, trimmable: false },
        ],
      },
      {
        id: 'rob-04',
        name: 'Pit Battery Charging Cart',
        materialId: 'plywood_18mm',
        parts: [
          { id: 'r4-1', label: 'Cart Base & Top', widthMm: 840, heightMm: 540, qty: 2, grainLocked: true, trimmable: true },
          { id: 'r4-2', label: 'Battery Divider', widthMm: 480, heightMm: 290, qty: 4, grainLocked: false, trimmable: true },
          { id: 'r4-3', label: 'Charger Shelf', widthMm: 560, heightMm: 340, qty: 2, grainLocked: false, trimmable: true },
        ],
      },
      {
        id: 'rob-05',
        name: 'Climber Arms & Motor Mounts',
        materialId: 'aluminum_2mm',
        parts: [
          { id: 'r5-1', label: 'Climber Gusset', widthMm: 460, heightMm: 260, qty: 4, grainLocked: false, trimmable: false },
          { id: 'r5-2', label: 'Motor Adapter Plate', widthMm: 280, heightMm: 220, qty: 6, grainLocked: false, trimmable: false },
          { id: 'r5-3', label: 'Chain Tension Bracket', widthMm: 320, heightMm: 180, qty: 4, grainLocked: false, trimmable: true },
        ],
      },
      {
        id: 'rob-06',
        name: 'Competition Tool Wall & Cubbies',
        materialId: 'plywood_18mm',
        parts: [
          { id: 'r6-1', label: 'Tool Backboard', widthMm: 1120, heightMm: 680, qty: 2, grainLocked: true, trimmable: true },
          { id: 'r6-2', label: 'Wrench Rack Shelf', widthMm: 580, heightMm: 240, qty: 4, grainLocked: false, trimmable: true },
          { id: 'r6-3', label: 'Side Cheek Panel', widthMm: 640, heightMm: 320, qty: 2, grainLocked: false, trimmable: true },
        ],
      },
      {
        id: 'rob-07',
        name: 'Driver Console & Display Windows',
        materialId: 'acrylic_5mm',
        parts: [
          { id: 'r7-1', label: 'Console Faceplate', widthMm: 780, heightMm: 390, qty: 2, grainLocked: false, trimmable: true },
          { id: 'r7-2', label: 'Camera Visor', widthMm: 360, heightMm: 240, qty: 4, grainLocked: false, trimmable: true },
          { id: 'r7-3', label: 'Team Number Plaque', widthMm: 420, heightMm: 260, qty: 4, grainLocked: false, trimmable: false },
        ],
      },
      {
        id: 'rob-08',
        name: 'Shooter Hood & Intake Gussets',
        materialId: 'aluminum_2mm',
        parts: [
          { id: 'r8-1', label: 'Hood Side Wall', widthMm: 720, heightMm: 480, qty: 2, grainLocked: false, trimmable: false },
          { id: 'r8-2', label: 'Bearing Block Plate', widthMm: 340, heightMm: 260, qty: 4, grainLocked: false, trimmable: false },
          { id: 'r8-3', label: 'Sensor Mount Tab', widthMm: 240, heightMm: 190, qty: 6, grainLocked: false, trimmable: true },
        ],
      },
      {
        id: 'rob-09',
        name: 'Travel Crate Dividers & Trays',
        materialId: 'plywood_18mm',
        parts: [
          { id: 'r9-1', label: 'Crate Tray Floor', widthMm: 760, heightMm: 480, qty: 2, grainLocked: false, trimmable: true },
          { id: 'r9-2', label: 'Spare Parts Divider', widthMm: 440, heightMm: 280, qty: 6, grainLocked: false, trimmable: true },
          { id: 'r9-3', label: 'Handle Brace', widthMm: 380, heightMm: 220, qty: 4, grainLocked: false, trimmable: true },
        ],
      },
      {
        id: 'rob-10',
        name: 'Pit Sponsor & Telemetry Panels',
        materialId: 'acrylic_5mm',
        parts: [
          { id: 'r10-1', label: 'Sponsor Sign Panel', widthMm: 620, heightMm: 440, qty: 2, grainLocked: false, trimmable: true },
          { id: 'r10-2', label: 'Battery Tag Plate', widthMm: 260, heightMm: 180, qty: 6, grainLocked: false, trimmable: false },
        ],
      },
      {
        id: 'rob-11',
        name: 'Spare Structural Brackets Batch',
        materialId: 'aluminum_2mm',
        parts: [
          { id: 'r11-1', label: 'Corner L-Plate', widthMm: 380, heightMm: 280, qty: 4, grainLocked: false, trimmable: false },
          { id: 'r11-2', label: 'Encoder Shroud', widthMm: 260, heightMm: 210, qty: 4, grainLocked: false, trimmable: true },
        ],
      },
      {
        id: 'rob-12',
        name: 'End-of-Season Trophy & Demo Stand',
        materialId: 'plywood_18mm',
        parts: [
          { id: 'r12-1', label: 'Display Plinth', widthMm: 680, heightMm: 420, qty: 2, grainLocked: true, trimmable: true },
          { id: 'r12-2', label: 'Riser Support', widthMm: 420, heightMm: 280, qty: 4, grainLocked: false, trimmable: true },
          { id: 'r12-3', label: 'Plaque Backer', widthMm: 340, heightMm: 240, qty: 3, grainLocked: false, trimmable: true },
        ],
      },
    ],
  },
  {
    id: 'community_woodshop_furniture',
    name: 'Community Woodshop Furniture Queue',
    subtitle: '10 sequential jobs · Birch Plywood 18mm & MDF Panel 12mm',
    description:
      'Simulates a neighborhood makerspace woodshop running ten consecutive member builds, where carcass offcuts from cabinets and desks supply shelves, drawer bottoms, jigs, and stools.',
    syntheticNotice: SYNTHETIC_NOTICE,
    jobs: [
      {
        id: 'wd-01',
        name: 'Library Bookcase Carcass',
        materialId: 'plywood_18mm',
        parts: [
          { id: 'w1-1', label: 'Tall Side Upright', widthMm: 1760, heightMm: 340, qty: 2, grainLocked: true, trimmable: false },
          { id: 'w1-2', label: 'Shelf Board', widthMm: 860, heightMm: 330, qty: 5, grainLocked: true, trimmable: true },
          { id: 'w1-3', label: 'Toe Kick Apron', widthMm: 860, heightMm: 140, qty: 2, grainLocked: false, trimmable: true },
        ],
      },
      {
        id: 'wd-02',
        name: 'CNC Router Sled & Crosscut Jigs',
        materialId: 'mdf_12mm',
        parts: [
          { id: 'w2-1', label: 'Sled Base Plate', widthMm: 980, heightMm: 640, qty: 2, grainLocked: false, trimmable: true },
          { id: 'w2-2', label: 'Fence Lamina', widthMm: 940, heightMm: 220, qty: 4, grainLocked: false, trimmable: false },
          { id: 'w2-3', label: 'Hold-Down Cheek', widthMm: 420, heightMm: 260, qty: 4, grainLocked: false, trimmable: true },
        ],
      },
      {
        id: 'wd-03',
        name: 'Entryway Shoe Bench',
        materialId: 'plywood_18mm',
        parts: [
          { id: 'w3-1', label: 'Bench Seat Top', widthMm: 1120, heightMm: 420, qty: 1, grainLocked: true, trimmable: true },
          { id: 'w3-2', label: 'Lower Shoe Shelf', widthMm: 1080, heightMm: 380, qty: 1, grainLocked: true, trimmable: true },
          { id: 'w3-3', label: 'Bench Leg Side', widthMm: 460, heightMm: 420, qty: 2, grainLocked: true, trimmable: false },
          { id: 'w3-4', label: 'Center Divider', widthMm: 400, heightMm: 380, qty: 2, grainLocked: false, trimmable: true },
        ],
      },
      {
        id: 'wd-04',
        name: 'Shop Drawer Bottoms & Templates',
        materialId: 'mdf_12mm',
        parts: [
          { id: 'w4-1', label: 'Wide Drawer Floor', widthMm: 620, heightMm: 460, qty: 4, grainLocked: false, trimmable: true },
          { id: 'w4-2', label: 'Routing Template', widthMm: 480, heightMm: 310, qty: 3, grainLocked: false, trimmable: true },
        ],
      },
      {
        id: 'wd-05',
        name: 'Student Study Desk & Hutch',
        materialId: 'plywood_18mm',
        parts: [
          { id: 'w5-1', label: 'Desk Surface', widthMm: 1280, heightMm: 660, qty: 1, grainLocked: true, trimmable: true },
          { id: 'w5-2', label: 'Gable Leg Panel', widthMm: 730, heightMm: 620, qty: 2, grainLocked: true, trimmable: false },
          { id: 'w5-3', label: 'Modesty Panel', widthMm: 1180, heightMm: 340, qty: 1, grainLocked: true, trimmable: true },
          { id: 'w5-4', label: 'Hutch Shelf', widthMm: 620, heightMm: 260, qty: 2, grainLocked: false, trimmable: true },
        ],
      },
      {
        id: 'wd-06',
        name: 'Nested Step Stools (Pair)',
        materialId: 'plywood_18mm',
        parts: [
          { id: 'w6-1', label: 'Stool Top', widthMm: 440, heightMm: 320, qty: 2, grainLocked: false, trimmable: true },
          { id: 'w6-2', label: 'Stool Side Frame', widthMm: 420, heightMm: 340, qty: 4, grainLocked: false, trimmable: true },
          { id: 'w6-3', label: 'Lower Step Tread', widthMm: 380, heightMm: 240, qty: 2, grainLocked: false, trimmable: true },
        ],
      },
      {
        id: 'wd-07',
        name: 'Acoustic Wall Diffuser Backings',
        materialId: 'mdf_12mm',
        parts: [
          { id: 'w7-1', label: 'Panel Frame Back', widthMm: 1050, heightMm: 580, qty: 3, grainLocked: false, trimmable: true },
          { id: 'w7-2', label: 'French Cleat Strip', widthMm: 560, heightMm: 180, qty: 6, grainLocked: false, trimmable: false },
        ],
      },
      {
        id: 'wd-08',
        name: 'Vinyl Record Storage Cube',
        materialId: 'plywood_18mm',
        parts: [
          { id: 'w8-1', label: 'Cube Top/Bottom', widthMm: 740, heightMm: 380, qty: 2, grainLocked: true, trimmable: false },
          { id: 'w8-2', label: 'Cube Side/Center', widthMm: 380, heightMm: 360, qty: 3, grainLocked: false, trimmable: false },
          { id: 'w8-3', label: 'Base Plinth Rail', widthMm: 680, heightMm: 220, qty: 2, grainLocked: false, trimmable: true },
        ],
      },
      {
        id: 'wd-09',
        name: 'Clamp Rack & Sandpaper Organizers',
        materialId: 'mdf_12mm',
        parts: [
          { id: 'w9-1', label: 'Organizer Shelf', widthMm: 460, heightMm: 320, qty: 4, grainLocked: false, trimmable: true },
          { id: 'w9-2', label: 'Side Divider', widthMm: 360, heightMm: 280, qty: 4, grainLocked: false, trimmable: true },
        ],
      },
      {
        id: 'wd-10',
        name: 'Classroom Cubby Trays',
        materialId: 'plywood_18mm',
        parts: [
          { id: 'w10-1', label: 'Cubby Base', widthMm: 520, heightMm: 360, qty: 4, grainLocked: false, trimmable: true },
          { id: 'w10-2', label: 'Cubby Side Wall', widthMm: 460, heightMm: 240, qty: 4, grainLocked: false, trimmable: true },
        ],
      },
    ],
  },
  {
    id: 'indie_packaging_signage',
    name: 'Indie Packaging & Signage Batch',
    subtitle: '10 sequential jobs · Corrugated Cardboard 4mm & Cast Acrylic 5mm',
    description:
      'Models a small studio producing protective flat-pack mailers, display trays, and laser-cut signage across ten client orders, salvaging large board and acrylic drops between runs.',
    syntheticNotice: SYNTHETIC_NOTICE,
    jobs: [
      {
        id: 'pkg-01',
        name: 'Ceramic Mug Protective Box Inserts',
        materialId: 'cardboard_4mm',
        parts: [
          { id: 'p1-1', label: 'Outer Wrap Blank', widthMm: 780, heightMm: 540, qty: 4, grainLocked: true, trimmable: false },
          { id: 'p1-2', label: 'Cell Divider Wall', widthMm: 460, heightMm: 280, qty: 6, grainLocked: false, trimmable: true },
          { id: 'p1-3', label: 'Top Cushion Pad', widthMm: 390, heightMm: 390, qty: 4, grainLocked: false, trimmable: true },
        ],
      },
      {
        id: 'pkg-02',
        name: 'Cafe Hanging Menu Boards',
        materialId: 'acrylic_5mm',
        parts: [
          { id: 'p2-1', label: 'Main Menu Panel', widthMm: 960, heightMm: 620, qty: 3, grainLocked: false, trimmable: true },
          { id: 'p2-2', label: 'Daily Special Tile', widthMm: 480, heightMm: 320, qty: 4, grainLocked: false, trimmable: true },
          { id: 'p2-3', label: 'Counter QR Stand', widthMm: 280, heightMm: 210, qty: 4, grainLocked: false, trimmable: false },
        ],
      },
      {
        id: 'pkg-03',
        name: 'Flat-Pack Art Print Mailers',
        materialId: 'cardboard_4mm',
        parts: [
          { id: 'p3-1', label: 'A2 Mailer Shell', widthMm: 680, heightMm: 520, qty: 4, grainLocked: true, trimmable: false },
          { id: 'p3-2', label: 'Corner Stiffener', widthMm: 420, heightMm: 260, qty: 6, grainLocked: false, trimmable: true },
        ],
      },
      {
        id: 'pkg-04',
        name: 'Craft Fair Counter Risers',
        materialId: 'acrylic_5mm',
        parts: [
          { id: 'p4-1', label: 'Riser Deck', widthMm: 540, heightMm: 320, qty: 4, grainLocked: false, trimmable: true },
          { id: 'p4-2', label: 'Riser Side Leg', widthMm: 320, heightMm: 240, qty: 6, grainLocked: false, trimmable: true },
        ],
      },
      {
        id: 'pkg-05',
        name: 'Bakery Pastry Tray Inserts',
        materialId: 'cardboard_4mm',
        parts: [
          { id: 'p5-1', label: 'Tray Base Sheet', widthMm: 580, heightMm: 420, qty: 5, grainLocked: false, trimmable: true },
          { id: 'p5-2', label: 'Slot Partition', widthMm: 410, heightMm: 210, qty: 6, grainLocked: false, trimmable: true },
        ],
      },
      {
        id: 'pkg-06',
        name: 'Museum Wayfinding Signs',
        materialId: 'acrylic_5mm',
        parts: [
          { id: 'p6-1', label: 'Corridor Sign Face', widthMm: 880, heightMm: 480, qty: 3, grainLocked: false, trimmable: true },
          { id: 'p6-2', label: 'Room Number Badge', widthMm: 360, heightMm: 260, qty: 6, grainLocked: false, trimmable: false },
        ],
      },
      {
        id: 'pkg-07',
        name: 'Bookshop Tabletop Easels',
        materialId: 'cardboard_4mm',
        parts: [
          { id: 'p7-1', label: 'Easel Backplate', widthMm: 480, heightMm: 340, qty: 6, grainLocked: false, trimmable: true },
          { id: 'p7-2', label: 'Folded Support Foot', widthMm: 340, heightMm: 240, qty: 6, grainLocked: false, trimmable: true },
        ],
      },
      {
        id: 'pkg-08',
        name: 'Retail Price & Spec Placards',
        materialId: 'acrylic_5mm',
        parts: [
          { id: 'p8-1', label: 'Display Placard', widthMm: 440, heightMm: 310, qty: 4, grainLocked: false, trimmable: true },
          { id: 'p8-2', label: 'Table Tent Panel', widthMm: 280, heightMm: 220, qty: 6, grainLocked: false, trimmable: false },
        ],
      },
      {
        id: 'pkg-09',
        name: 'Subscription Box Dividers',
        materialId: 'cardboard_4mm',
        parts: [
          { id: 'p9-1', label: 'Box Liner Sheet', widthMm: 640, heightMm: 440, qty: 4, grainLocked: false, trimmable: true },
          { id: 'p9-2', label: 'Product Cradle', widthMm: 380, heightMm: 260, qty: 6, grainLocked: false, trimmable: true },
        ],
      },
      {
        id: 'pkg-10',
        name: 'Window Promo Hanging Badges',
        materialId: 'acrylic_5mm',
        parts: [
          { id: 'p10-1', label: 'Feature Sign Board', widthMm: 520, heightMm: 360, qty: 3, grainLocked: false, trimmable: true },
          { id: 'p10-2', label: 'Tag Insert', widthMm: 260, heightMm: 200, qty: 6, grainLocked: false, trimmable: true },
        ],
      },
    ],
  },
];
