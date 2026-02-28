const User = require('../models/User');
const PAGE_SIZE = 5;
const adminController = {};

adminController.getSellerUserList = async(req, res) => {
    try {
        const {name, email, start, end, approval} = req.query;
        const condition = {lvl: 'seller'};
        if(name){
            condition.name = {$regex: name, $options: 'i'};
        }
        if(email){
            condition.email = {$regex: email, $options: 'i'};
        }
        if(start && end){
            const startDate = new Date(start);
            const endDate = new Date(end);
            endDate.setHours(23, 59, 59, 999); // 종료일 포함
            condition.createdAt = { $gte: startDate, $lte: endDate };
        }
        if(approval === 'true'){
            condition.approval = false;
        }
        let query = User.find(condition);
        let response = {status: 'success'};

        const sellerList = await query.exec();
        response.data = sellerList;

        res.status(200).json(response);
    } catch (error) {
        res.status(400).json({status: 'fail', message: error.message});
    }
};

adminController.updateSellerApproval = async(req, res) => {
    try {
        const userId = req.params.id;
        const {flag} = req.body;
        const seller = await User.findByIdAndUpdate({_id: userId}, {approval: flag}, {new: true});

        res.status(200).json({status: 'success', data: seller});
    } catch (error) {
        return res.status(400).json({status: 'fail', message: error.message})
    }
};

adminController.updateSellerAllApproval = async(req, res) => {
    try {
        const sellers = await User.updateMany({lvl: 'seller'}, {$set: {approval: true}});
        res.status(200).json({status: 'success', data: sellers});
    } catch (error) {
        return res.status(400).json({status: 'fail', message: error.message})
    }
};

module.exports = adminController;