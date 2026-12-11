import { getElements } from '../services/boardService.js';

// @desc    Get the current whiteboard (live copy if the board is active, otherwise from MongoDB)
// @route   GET /api/workspaces/:workspaceId/whiteboard
// Editing happens over the socket ("board:ops"). There is deliberately no REST write
// endpoint: a second writer would race the live board and overwrite people's work.
export const getWhiteboard = async (req, res, next) => {
  try {
    const { elements, version } = await getElements(req.params.workspaceId);
    res.status(200).json({ success: true, whiteboard: { elements, version } });
  } catch (err) {
    next(err);
  }
};
