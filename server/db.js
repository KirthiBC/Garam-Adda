import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand, GetCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";

const db = DynamoDBDocumentClient.from(new DynamoDBClient({
  region: process.env.AWS_REGION || "ap-south-1",
}));
const TableName = "Rooms";

export async function createRoom(room) {
  await db.send(new PutCommand({
    TableName, Item: room,
    ConditionExpression: "attribute_not_exists(roomCode)",
  }));
}

export async function getRoom(roomCode) {
  const { Item } = await db.send(new GetCommand({ TableName, Key: { roomCode } }));
  return Item;
}

// Works only while the room is open and the timer hasn't ended
export async function addItem(roomCode, item) {
  const r = await db.send(new UpdateCommand({
    TableName, Key: { roomCode },
    UpdateExpression: "SET #i = list_append(#i, :new)",
    ConditionExpression: "#s = :open AND lockAt > :now",
    ExpressionAttributeNames: { "#i": "items", "#s": "status" },
    ExpressionAttributeValues: { ":new": [item], ":open": "open", ":now": Date.now() },
    ReturnValues: "ALL_NEW",
  }));
  return r.Attributes;
}

export async function setStatus(roomCode, status) {
  await db.send(new UpdateCommand({
    TableName, Key: { roomCode },
    UpdateExpression: "SET #s = :v",
    ExpressionAttributeNames: { "#s": "status" },
    ExpressionAttributeValues: { ":v": status },
  }));

}

// Lock only if still open (so it never overwrites "settle")
export async function lockIfOpen(roomCode) {
  try {
    await db.send(new UpdateCommand({
      TableName, Key: { roomCode },
      UpdateExpression: "SET #s = :l",
      ConditionExpression: "#s = :o",
      ExpressionAttributeNames: { "#s": "status" },
      ExpressionAttributeValues: { ":l": "locked", ":o": "open" },
    }));
  } catch {}
}

export async function settleRoom(roomCode, prices, packaging) {
  await db.send(new UpdateCommand({
    TableName, Key: { roomCode },
    UpdateExpression: "SET #s = :settle, #pr = :p, #pk = :k,#pay=if_not_exists(#pay,:empty)",
    ConditionExpression: "#s = :locked",
    ExpressionAttributeNames: { "#s": "status", "#pr": "prices", "#pk": "packaging","#pay":"payments", },
    ExpressionAttributeValues: { ":settle": "settle", ":locked": "locked", ":p": prices, ":k": packaging ,":empty":{}},
  }));
}

// export async function setPayment(roomCode, person, value) {
//   await db.send(new UpdateCommand({
//     TableName, Key: { roomCode },
//     UpdateExpression: "SET #pay.#p = :v",
//     ConditionExpression: "#s = :settle",
//     ExpressionAttributeNames: { "#pay": "payments", "#p": person, "#s": "status" },
//     ExpressionAttributeValues: { ":v": value, ":settle": "settle" },
//   }));
// }

// export async function setPayment(roomCode, person, value) {
//   await db.send(new UpdateCommand({
//     TableName,
//     Key: { roomCode },
//     UpdateExpression: "SET #pay = if_not_exists(#pay, :empty), #pay.#p = :v",
//     ConditionExpression: "#s = :settle",
//     ExpressionAttributeNames: {
//       "#pay": "payments",
//       "#p": person,
//       "#s": "status",
//     },
//     ExpressionAttributeValues: {
//       ":empty": {},
//       ":v": value,
//       ":settle": "settle",
//     },
//   }));
// }

export async function setPayment(roomCode, person, value) {
  await db.send(new UpdateCommand({
    TableName,
    Key: { roomCode },
    UpdateExpression: "SET #pay.#p = :v",
    ConditionExpression: "#s = :settle",
    ExpressionAttributeNames: {
      "#pay": "payments",
      "#p": person,
      "#s": "status",
    },
    ExpressionAttributeValues: {
      ":v": value,
      ":settle": "settle",
    },
  }));
}
