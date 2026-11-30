import React, { useState, useEffect } from 'react';
import { supabase } from '../utils/supabase';

export default function SupabaseTodosExample() {
  const [todos, setTodos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    async function getTodos() {
      try {
        setLoading(true);
        const { data, error } = await supabase.from('todos').select();
        if (error) {
          setError(error.message);
        } else if (data) {
          setTodos(data);
        }
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }

    getTodos();
  }, []);

  return (
    <div className="p-4 bg-slate-900 border border-slate-800 rounded-xl text-white">
      <h3 className="text-lg font-bold mb-2">Supabase Todos Test</h3>
      {loading && <p className="text-slate-400">Loading todos from Supabase...</p>}
      {error && <p className="text-amber-400 text-sm">Supabase response: {error}</p>}
      {todos.length === 0 && !loading && !error && (
        <p className="text-slate-400 text-sm">No todos found in Supabase table 'todos'.</p>
      )}
      <ul className="list-disc pl-5 space-y-1">
        {todos.map((todo) => (
          <li key={todo.id}>{todo.name || todo.title || JSON.stringify(todo)}</li>
        ))}
      </ul>
    </div>
  );
}
