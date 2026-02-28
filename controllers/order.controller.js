const Order = require("../models/Order");
const { randomStringGenerator } = require("../utils/randomStringGenerator");
const lectureController = require("./lecture.controller");
const Lecture = require("../models/Lecture");

const PAGE_SIZE = 3;
const ITEM_STATUS = ["preparing", "shipping", "delivered", "refund"];
const DEFAULT_STATUS = "preparing";

const orderController = {};

const normalizeStatus = (status) =>
  ITEM_STATUS.includes(status) ? status : DEFAULT_STATUS;

const buildOrderStatus = (items = []) => {
  const statuses = items.map((item) => normalizeStatus(item.status));
  if (statuses.some((s) => s === "refund")) return "refund";
  if (statuses.length > 0 && statuses.every((s) => s === "delivered")) return "delivered";
  if (statuses.some((s) => s === "shipping" || s === "delivered")) return "shipping";
  return "preparing";
};

orderController.createOrder = async (req, res) => {
  try {
    const { userId } = req;
    const { shipAddrss, contact, ttlPrc, orderList } = req.body;

    const insufficientStockItems = await lectureController.checkItemListStock(orderList);
    if (insufficientStockItems.length > 0) {
      const errorMessage = insufficientStockItems.reduce(
        (total, item) => (total += item.message),
        ""
      );
      throw new Error(errorMessage);
    }

    const normalizedItems = (orderList || []).map((item) => ({
      ...item,
      status: normalizeStatus(item.status),
    }));

    const newOrder = new Order({
      userId,
      ttlPrc,
      shipAddrss,
      contact,
      items: normalizedItems,
      status: buildOrderStatus(normalizedItems),
      orderNum: randomStringGenerator(),
    });

    await newOrder.save();

    res.status(200).json({ status: "success", orderNum: newOrder.orderNum });
  } catch (error) {
    res.status(400).json({ status: "fail", message: error.message });
  }
};

orderController.getOrder = async (req, res) => {
  try {
    const { userId } = req;
    const { page } = req.query;

    const orderList = await Order.find({ userId })
      .populate({
        path: "items",
        populate: {
          path: "lectureId",
          model: "Lecture",
        },
      })
      .populate({
        path: "userId",
        model: "User",
      })
      .skip((page - 1) * PAGE_SIZE)
      .limit(PAGE_SIZE);

    const totalItemCnt = await Order.find({ userId }).countDocuments();
    const totalPageNum = Math.ceil(totalItemCnt / PAGE_SIZE);

    res.status(200).json({ status: "success", orderList, totalPageNum });
  } catch (error) {
    res.status(400).json({ status: "fail", message: error.message });
  }
};

orderController.getOrderList = async (req, res) => {
  try {
    const { userId } = req;
    const { page, ordernum } = req.query;
    const condition = {};

    if (ordernum) {
      condition.orderNum = { $regex: ordernum, $options: "i" };
    }

    const lectureIds = await Lecture.find({ userId }).distinct("_id");
    condition["items.lectureId"] = { $in: lectureIds };

    let query = Order.find(condition);
    const response = { status: "success" };

    if (page) {
      query.skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE);
      const totalItemCnt = await Order.countDocuments(condition);
      response.totalPageNum = Math.ceil(totalItemCnt / PAGE_SIZE);
    }

    const rawOrderList = await query
      .populate({
        path: "items",
        populate: {
          path: "lectureId",
          model: "Lecture",
        },
      })
      .populate({
        path: "userId",
        model: "User",
      })
      .lean()
      .exec();

    const lectureIdSet = new Set(lectureIds.map((id) => String(id)));

    const orderList = rawOrderList
      .map((order) => {
        const sellerItems = (order.items || [])
          .filter((item) => {
            const lectureId = item.lectureId?._id || item.lectureId;
            return lectureIdSet.has(String(lectureId));
          })
          .map((item) => ({
            ...item,
            status: normalizeStatus(item.status),
          }));

        if (sellerItems.length === 0) return null;

        return {
          ...order,
          items: sellerItems,
          // 판매자 화면에서는 본인 아이템 기준 상태를 보여줌
          status: buildOrderStatus(sellerItems),
        };
      })
      .filter(Boolean);

    response.orderList = orderList;
    res.status(200).json(response);
  } catch (error) {
    res.status(400).json({ status: "fail", message: error.message });
  }
};

// 주문 상세 팝업에서 "저장 버튼 1개"로 여러 item 상태를 한 번에 저장
orderController.updateOrder = async (req, res) => {
  try {
    const { orderId } = req.params;
    const { items } = req.body; // [{ itemId, status }]
    const { userId } = req;

    if (!Array.isArray(items) || items.length === 0) {
      throw new Error("No item status payload.");
    }

    const lectureIds = await Lecture.find({ userId }).distinct("_id");
    const lectureIdSet = new Set(lectureIds.map((id) => String(id)));

    const order = await Order.findById(orderId);
    if (!order) {
      throw new Error("Order not found.");
    }

    const payloadMap = new Map();
    items.forEach((item) => {
      if (!item?.itemId) return;
      payloadMap.set(String(item.itemId), normalizeStatus(item.status));
    });

    if (payloadMap.size === 0) {
      throw new Error("No valid item status payload.");
    }

    let updatedCount = 0;

    order.items.forEach((orderItem) => {
      const itemId = String(orderItem._id);
      if (!payloadMap.has(itemId)) return;

      const lectureId = String(orderItem.lectureId);
      if (!lectureIdSet.has(lectureId)) {
        throw new Error("You can update only your lecture items.");
      }

      orderItem.status = payloadMap.get(itemId);
      updatedCount += 1;
    });

    if (updatedCount !== payloadMap.size) {
      throw new Error("Some order items were not found.");
    }

    order.status = buildOrderStatus(order.items);
    await order.save();

    const updated = await Order.findById(orderId)
      .populate({
        path: "items",
        populate: { path: "lectureId", model: "Lecture" },
      })
      .populate({ path: "userId", model: "User" });

    res.status(200).json({ status: "success", data: updated });
  } catch (error) {
    return res.status(400).json({ status: "fail", error: error.message });
  }
};

module.exports = orderController;
