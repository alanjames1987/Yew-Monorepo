// import { useState } from 'react';
// import {
//   Button,
//   Card,
//   Input,
// } from '@radix-ui/react'

// export default function Home() {
//   const [input, setInput] = useState('');
//   const [chats, setChats] = useState([
//     { id: 1, title: 'Welcome Chat', date: '2023-10-24' },
//     { id: 2, title: 'Previous Discussion', date: '2023-10-23' },
//   ]);

//   const handleSubmit = (e) => {
//     e.preventDefault();
//     // Handle the query submission
//     console.log('Query submitted:', input);
//     setInput('');
//   };

//   return (
//     <div className="flex h-screen bg-gray-50">
//       {/* Sidebar */}
//       <div className="w-64 bg-white border-r border-gray-200 p-4 overflow-y-auto">
//         <div className="mb-4">
//           <Input
//             value={input}
//             onChange={(e) => setInput(e.target.value)}
//             placeholder="Search conversations..."
//             variant="outline"
//           />
//         </div>

//         <h2 className="text-lg font-semibold mb-4">Chats</h2>

//         <ul className="space-y-2">
//           {chats.map((chat) => (
//             <li key={chat.id} className="flex items-center justify-between p-2 hover:bg-gray-50 rounded cursor-pointer">
//               <div>
//                 <h3 className="font-medium">{chat.title}</h3>
//                 <p className="text-sm text-gray-500">{chat.date}</p>
//               </div>
//             </li>
//           ))}
//         </ul>
//       </div>

//       {/* Main Content */}
//       <div className="flex-1 flex flex-col overflow-hidden">
//         {/* Search Bar */}
//         <div className="p-4 border-b border-gray-200">
//           <div className="flex gap-2">
//             <Input
//               value={input}
//               onChange={(e) => setInput(e.target.value)}
//               placeholder="Type your query here..."
//               variant="outline"
//               style={{ flex: 1 }}
//             />
//             <Button onClick={handleSubmit} variant="default">
//               Search
//             </Button>
//           </div>
//         </div>

//         {/* Chat History */}
//         <div className="flex-1 overflow-y-auto p-4 bg-white">
//           <Card className="w-full max-w-2xl mx-auto">
//             <CardHeader>Recent Queries</CardHeader>
//             <CardContent>
//               <div className="space-y-4">
//                 {['Welcome Chat', 'Previous Discussion'].map((query) => (
//                   <div key={query} className="border-b border-gray-100 last:border-0 pb-2">
//                     <h3 className="text-lg font-medium">{query}</h3>
//                     <p className="text-sm text-gray-500">See discussion history here...</p>
//                   </div>
//                 ))}
//               </div>
//             </CardContent>
//           </Card>
//         </div>
//       </div>
//     </div>
//   );
// }
