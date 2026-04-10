const express = require('express');
const path = require('path');
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const authMiddleware = require('./auth');
const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

mongoose.connect("mongodb://127.0.0.1:27017/footballDB")
  .then(() => console.log("MongoDB connected"))
  .catch(err => console.log(err));

const userSchema = new mongoose.Schema({
  username: String,
  password: String
});
const User = mongoose.model("User", userSchema);

const commentSchema = new mongoose.Schema({
  username: String,
  text: String,
  createdAt: { type: Date, default: Date.now }
}, { timestamps: true });

const postSchema = new mongoose.Schema({
  title: String,
  content: String,
  username: String,
  likes: { type: Number, default: 0 },
  dislikes: { type: Number, default: 0 },
  likedBy: [String],
  dislikedBy: [String],
  comments: [commentSchema]
}, { timestamps: true });
const Post = mongoose.model("Post", postSchema);

// Routes
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'home.html'));
});

// Register
app.post('/register', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.json({ success: false, message: "All fields required" });

  try {
    const existing = await User.findOne({ username });
    if (existing) return res.json({ success: false, message: "User exists" });

    const hash = await bcrypt.hash(password, 10);
    const newUser = new User({ username, password: hash });
    await newUser.save();
    res.json({ success: true, message: "Registered successfully" });
  } catch (err) {
    console.error(err);
    res.json({ success: false, message: "Error registering user" });
  }
});

// Login
app.post('/login', async (req, res) => {
  const { username, password } = req.body;
  try {
    const user = await User.findOne({ username });
    if (!user) return res.json({ success: false, message: "Invalid credentials" });

    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.json({ success: false, message: "Invalid credentials" });

    const token = jwt.sign({ username: user.username }, "your_secret_key", { expiresIn: "1h" });
    res.json({ success: true, username: user.username, token });
  } catch (err) {
    console.error(err);
    res.json({ success: false, message: "Error logging in" });
  }
});

// Get posts
app.get('/posts', async (req, res) => {
  try {
    const search = req.query.search;
    let query = {};

    if (search) {
      query.title = { $regex: search, $options: 'i' };
    }

    const posts = await Post.find(query).sort({ _id: -1 });
    res.json(posts);
  } catch (err) {
    console.error(err);
    res.json([]);
  }
});

// Create post
app.post('/posts', authMiddleware, async (req, res) => {
  const { title, content } = req.body;
  if (!title || !content) return res.json({ success: false, message: "All fields required" });

  try {
    const newPost = new Post({ title, content, username: req.user.username });
    await newPost.save();
    res.json({ success: true, post: newPost });
  } catch (err) {
    console.error(err);
    res.json({ success: false, message: "Error creating post" });
  }
});

// Delete post
app.delete('/posts/:id', authMiddleware, async (req, res) => {
  try {
    const post = await Post.findById(req.params.id);
    if (!post) return res.json({ success: false, message: "Post not found" });
    await Post.findByIdAndDelete(req.params.id);
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.json({ success: false, message: "Error deleting post" });
  }
});

// Like/Dislike toggle
app.post('/posts/:id/like', authMiddleware, async (req, res) => {
  try {
    const post = await Post.findById(req.params.id);
    if (!post) return res.json({ success: false, message: "Post not found" });

    const user = req.user.username;

    // Toggle like
    if (post.likedBy.includes(user)) {
      post.likes--;
      post.likedBy = post.likedBy.filter(u => u !== user);
    } else {
      post.likes++;
      post.likedBy.push(user);
      // Remove dislike if exists
      if (post.dislikedBy.includes(user)) {
        post.dislikes--;
        post.dislikedBy = post.dislikedBy.filter(u => u !== user);
      }
    }

    await post.save();
    res.json({ success: true, likes: post.likes, dislikes: post.dislikes });
  } catch (err) {
    console.error(err);
    res.json({ success: false, message: "Error liking post" });
  }
});

app.post('/posts/:id/dislike', authMiddleware, async (req, res) => {
  try {
    const post = await Post.findById(req.params.id);
    if (!post) return res.json({ success: false, message: "Post not found" });

    const user = req.user.username;

    // Toggle dislike
    if (post.dislikedBy.includes(user)) {
      post.dislikes--;
      post.dislikedBy = post.dislikedBy.filter(u => u !== user);
    } else {
      post.dislikes++;
      post.dislikedBy.push(user);
      // Remove like if exists
      if (post.likedBy.includes(user)) {
        post.likes--;
        post.likedBy = post.likedBy.filter(u => u !== user);
      }
    }

    await post.save();
    res.json({ success: true, likes: post.likes, dislikes: post.dislikes });
  } catch (err) {
    console.error(err);
    res.json({ success: false, message: "Error disliking post" });
  }
});

// Comments
app.get('/comments/:postId', async (req, res) => {
  try {
    const post = await Post.findById(req.params.postId);
    if (!post) return res.json([]);
    res.json(post.comments);
  } catch (err) {
    console.error(err);
    res.json([]);
  }
});

app.post('/posts/:postId/comment', authMiddleware, async (req, res) => {
  const { content } = req.body;
  if (!content) return res.json({ success: false, message: "Comment cannot be empty" });

  try {
    const post = await Post.findById(req.params.postId);
    if (!post) return res.json({ success: false, message: "Post not found" });

    const comment = { username: req.user.username, text: content };
    post.comments.push(comment);
    await post.save();

    res.json({ success: true, comment });
  } catch (err) {
    console.error(err);
    res.json({ success: false, message: "Error adding comment" });
  }
});

// DELETE comment
app.delete('/posts/:postId/comment/:commentId', authMiddleware, async (req, res) => {
    const { postId, commentId } = req.params;
    const username = req.user.username;

    try {
        const post = await Post.findById(postId);
        if (!post) return res.json({ success: false, message: "Post not found" });

        const commentIndex = post.comments.findIndex(c => c._id.toString() === commentId);
        if (commentIndex === -1) return res.json({ success: false, message: "Comment not found" });
        post.comments.splice(commentIndex, 1);

        await post.save();

        res.json({ success: true, message: "Comment deleted" });
    } catch (err) {
        console.error(err);
        res.json({ success: false, message: "Error deleting comment" });
    }
});


app.listen(3000, () => console.log("Server running on http://localhost:3000"));