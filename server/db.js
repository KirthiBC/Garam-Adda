import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand, GetCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";

const db = DynamoDBDocumentClient.from(new DynamoDBClient({ region: process.env.AWS_REGION }));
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