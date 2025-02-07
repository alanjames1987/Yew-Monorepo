// // pages/index.js
// import { useState } from 'react';
// import { cn } from "@/lib/utils" // Assuming you have this utility from shadcn/ui setup
// import { Button } from "@/components/ui/button"
// import { Input } from "@/components/ui/input"
// import { Label } from "@/components/ui/label"
// import { Textarea } from "@/components/ui/textarea"
// import { Separator } from "@/components/ui/separator"
// import { ScrollArea } from "@/components/ui/scroll-area"

// export default function Home() {
//   const [messages, setMessages] = useState([]);
//   const [userInput, setUserInput] = useState("");

//   const handleSendMessage = () => {
//     if (userInput.trim() !== "") {
//       setMessages([...messages, { type: 'user', content: userInput }]);
//       // Here you would send the message to your API
//       // and update the messages state with the response.
//       setTimeout(() => { // Simulate API response
//         setMessages([...messages, { type: 'user', content: userInput }, { type: 'bot', content: "This is a simulated bot response." }]);
//       }, 500);
//       setUserInput("");
//     }
//   };

//   return (
//     <div className="h-screen flex bg-background">
//       {/* Sidebar */}
//       <aside className="w-64 bg-secondary border-r border-border">
//         <ScrollArea className="h-full">
//           <div className="p-4">
//             <h2 className="text-lg font-semibold mb-2">Conversations</h2>
//             {/* Map through your conversations here */}
//             <div>
//               <Button variant="outline" className="w-full justify-start mb-2">New Chat</Button>
//               <Button variant="outline" className="w-full justify-start mb-2">Conversation 1</Button>
//               <Button variant="outline" className="w-full justify-start mb-2">Conversation 2</Button>

//             </div>
//           </div>
//         </ScrollArea>
//       </aside>

//       {/* Main Content */}
//       <main className="flex-1 p-6">
//         <div className="h-[calc(100vh-100px)] overflow-y-auto"> {/* Adjust height as needed */}

//           {messages.map((message, index) => (
//             <div key={index} className={`mb-4 ${message.type === 'user' ? 'text-right' : 'text-left'}`}>
//               <div className={cn("inline-block p-3 rounded-lg", message.type === 'user' ? "bg-blue-500 text-white" : "bg-gray-200 text-gray-800")}>
//                 {message.content}
//               </div>
//             </div>
//           ))}
//         </div>

//         <div className="mt-4 flex items-center"> {/* Input area at bottom */}
//           <Textarea
//             placeholder="Enter your message..."
//             className="flex-grow mr-2 resize-none"
//             value={userInput}
//             onChange={(e) => setUserInput(e.target.value)}
//             rows={1} // Start with one row, expand as needed
//             onKeyDown={(e) => {
//               if (e.key === 'Enter' && !e.shiftKey) {
//                 e.preventDefault();
//                 handleSendMessage();
//               }
//             }}

//           />
//           <Button onClick={handleSendMessage}>Send</Button>
//         </div>
//       </main>
//     </div>
//   );
// }
