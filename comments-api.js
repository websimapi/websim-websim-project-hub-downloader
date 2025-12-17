export async function setupCommentsAPI() {
    const project = await window.websim.getCurrentProject();
    const projectId = project.id;

    return {
        async getComments(filter = 'all') {
            try {
                let url = `/api/v1/projects/${projectId}/comments?first=50`;
                
                if (filter === 'tips') {
                    url += `&only_tips=true`;
                }

                const response = await fetch(url);
                const data = await response.json();
                let comments = data.comments.data;

                if (filter === 'links') {
                    // Filter comments that contain a websim project link
                    comments = comments.filter(c => 
                        c.comment.raw_content.includes('websim.ai/p/') || 
                        c.comment.raw_content.includes('websim.ai/@')
                    );
                }

                // Sort by best if it's tips
                if (filter === 'tips') {
                    comments.sort((a, b) => (b.comment.card_data?.credits_spent || 0) - (a.comment.card_data?.credits_spent || 0));
                }

                return comments;
            } catch (err) {
                console.error("Error fetching comments:", err);
                return [];
            }
        },

        async postProject(content, credits = 0) {
            return window.websim.postComment({
                content,
                credits
            });
        }
    };
}

