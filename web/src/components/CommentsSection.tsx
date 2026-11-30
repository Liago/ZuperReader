'use client';

import { useState, useEffect } from 'react';
import { addComment, getComments, deleteComment, updateComment } from '@/lib/api';
import type { Comment } from '@/lib/supabase';
import UserAvatar from './UserAvatar';
import ConfirmationModal from './ConfirmationModal';

interface CommentsSectionProps {
	articleId: string;
	userId: string;
	initialCommentCount: number;
}

export default function CommentsSection({ articleId, userId }: CommentsSectionProps) {
	const [comments, setComments] = useState<Comment[]>([]);
	const [newComment, setNewComment] = useState('');
	const [loading, setLoading] = useState(false);
	const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
	const [editContent, setEditContent] = useState('');
	
	// Confirmation Modal State
	const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
	const [commentToDelete, setCommentToDelete] = useState<string | null>(null);

	useEffect(() => {
		const loadComments = async () => {
			try {
				const data = await getComments(articleId);
				setComments(data);
			} catch (error) {
				console.error('Error loading comments:', error);
			}
		};
		loadComments();
	}, [articleId]);

	const handleAddComment = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!newComment.trim() || loading) return;

		setLoading(true);
		try {
			const comment = await addComment(articleId, userId, newComment);
			setComments([comment, ...comments]);
			setNewComment('');
		} catch (error) {
			console.error('Error adding comment:', error);
			// Ideally we would show a toast here instead of alert
			// alert('Failed to add comment');
		} finally {
			setLoading(false);
		}
	};

	const confirmDeleteComment = (commentId: string) => {
		setCommentToDelete(commentId);
		setIsDeleteModalOpen(true);
	};

	const handleDeleteComment = async () => {
		if (!commentToDelete) return;

		try {
			await deleteComment(commentToDelete, articleId);
			setComments(comments.filter(c => c.id !== commentToDelete));
		} catch (error) {
			console.error('Error deleting comment:', error);
			// alert('Failed to delete comment');
		} finally {
			setCommentToDelete(null);
			setIsDeleteModalOpen(false);
		}
	};

	const handleEditComment = async (commentId: string) => {
		if (!editContent.trim()) return;

		try {
			const updatedComment = await updateComment(commentId, editContent);
			setComments(comments.map(c => c.id === commentId ? updatedComment : c));
			setEditingCommentId(null);
			setEditContent('');
		} catch (error) {
			console.error('Error updating comment:', error);
			// alert('Failed to update comment');
		}
	};

	const startEditing = (comment: Comment) => {
		setEditingCommentId(comment.id);
		setEditContent(comment.content);
	};

	const cancelEditing = () => {
		setEditingCommentId(null);
		setEditContent('');
	};

	return (
		<div className="mt-8 border-t border-app-line pt-8">
			<h2 className="text-2xl font-bold mb-6 text-ink">
				Comments ({comments.length})
			</h2>

			{/* Add Comment Form */}
			<form onSubmit={handleAddComment} className="mb-8">
				<textarea
					value={newComment}
					onChange={(e) => setNewComment(e.target.value)}
					placeholder="Write a comment..."
					className="w-full px-4 py-3 border border-app-line rounded-lg focus:ring-2 focus:ring-accent focus:border-transparent resize-none text-ink bg-app-card placeholder:text-app-muted"
					rows={3}
					disabled={loading}
				/>
				<div className="mt-2 flex justify-end">
					<button
						type="submit"
						disabled={loading || !newComment.trim()}
						className="px-6 py-2 bg-accent text-app-page rounded-lg hover:bg-accent-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
					>
						{loading ? 'Posting...' : 'Post Comment'}
					</button>
				</div>
			</form>

			{/* Comments List */}
			<div className="space-y-4">
				{comments.length === 0 ? (
					<p className="text-app-muted text-center py-8">No comments yet. Be the first to comment!</p>
				) : (
					comments.map((comment) => (
						<div key={comment.id} className="bg-app-surface rounded-lg p-4">
							<div className="flex items-start justify-between mb-2">
								<div className="flex-1">
									<div className="flex items-center gap-2 mb-1">
										<UserAvatar
											avatarUrl={comment.author_avatar_url}
											displayName={comment.author_display_name}
											size="xs"
										/>
										<span className="font-medium text-ink">
											{comment.author_display_name || 'Anonymous'}
										</span>
									</div>
									<p className="text-sm text-app-muted">
										{new Date(comment.created_at).toLocaleDateString('en-US', {
											year: 'numeric',
											month: 'long',
											day: 'numeric',
											hour: '2-digit',
											minute: '2-digit'
										})}
									</p>
								</div>
								{comment.user_id === userId && (
									<div className="flex gap-2">
										<button
											onClick={() => startEditing(comment)}
											className="text-accent hover:text-accent-800 text-sm font-medium"
										>
											Edit
										</button>
										<button
											onClick={() => confirmDeleteComment(comment.id)}
											className="text-red-600 hover:text-red-800 dark:text-red-400 dark:hover:text-red-300 text-sm font-medium"
										>
											Delete
										</button>
									</div>
								)}
							</div>

							{editingCommentId === comment.id ? (
								<div className="mt-2">
									<textarea
										value={editContent}
										onChange={(e) => setEditContent(e.target.value)}
										className="w-full px-3 py-2 border border-app-line rounded-lg focus:ring-2 focus:ring-accent focus:border-transparent resize-none text-ink bg-app-card"
										rows={3}
									/>
									<div className="mt-2 flex gap-2">
										<button
											onClick={() => handleEditComment(comment.id)}
											className="px-4 py-1 bg-accent text-app-page rounded hover:bg-accent-600 text-sm"
										>
											Save
										</button>
										<button
											onClick={cancelEditing}
											className="px-4 py-1 bg-app-line text-ink rounded hover:bg-app-muted text-sm"
										>
											Cancel
										</button>
									</div>
								</div>
							) : (
								<p className="text-ink whitespace-pre-wrap">{comment.content}</p>
							)}
						</div>
					))
				)}
			</div>

			<ConfirmationModal
				isOpen={isDeleteModalOpen}
				onClose={() => setIsDeleteModalOpen(false)}
				onConfirm={handleDeleteComment}
				title="Delete Comment"
				message="Are you sure you want to delete this comment? This action cannot be undone."
				confirmText="Delete"
				cancelText="Cancel"
				isDestructive={true}
			/>
		</div>
	);
}
