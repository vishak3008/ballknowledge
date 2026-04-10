const jwt = require('jsonwebtoken');

function authMiddleware(req, res, next) {
    const token = req.headers['authorization']; 

    if (!token) {
        return res.status(401).json({ success: false, message: "Access denied. No token provided." });
    }

    try {
        const decoded = jwt.verify(token, 'your_secret_key'); 
        req.user = decoded; 
        next(); 
    } catch (err) {
        res.status(400).json({ success: false, message: "Invalid token" });
    }
}

module.exports = authMiddleware;
