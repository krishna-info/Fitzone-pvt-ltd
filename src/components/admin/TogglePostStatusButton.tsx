'use client';

import { useState } from 'react';
import { togglePostStatus } from '@/app/admin/blog-actions';
import { Eye, EyeOff } from 'lucide-react';

interface TogglePostStatusButtonProps {
  id: string;
  isPublished: boolean;
}

export function TogglePostStatusButton({
  id,
  isPublished,
}: TogglePostStatusButtonProps) {
  const [loading, setLoading] = useState(false);

  const handleToggle = async () => {
    setLoading(true);
    try {
      const result = await togglePostStatus(id, !isPublished);
      if (result?.error) {
        alert(result.error);
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to update post status');
    } finally {
      setLoading(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      disabled={loading}
      title={isPublished ? 'Unpublish (move to Draft)' : 'Publish article'}
      className={`p-2 rounded-lg border transition-colors ${
        isPublished
          ? 'bg-green-50 text-green-700 border-green-200 hover:bg-green-100'
          : 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'
      } disabled:opacity-50`}
    >
      {isPublished ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
    </button>
  );
}
